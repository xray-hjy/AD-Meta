"""Publication and provenance regressions for the independent raw-source pipeline."""
import json

import pytest

from app.core import database
from app.core.migrations import upgrade_database
from app.domain.mag import MagDataError, MagScope
from app.services import cohort_import as importer
from app.services import cohort_repository as repository
from app.services.mag_analysis_service import crosswalk_page, load_mag_dataset, overview
from app.services.mag_source_adapters import parse_bgc, parse_drep, parse_trees


@pytest.fixture
def source_cohort(tmp_path, monkeypatch):
    database.dispose_engine()
    monkeypatch.setattr(database, 'DB_ENGINE', 'sqlite')
    monkeypatch.setattr(database, 'DB_PATH', tmp_path / 'test.sqlite3')
    upgrade_database()
    monkeypatch.setattr(importer, 'BACKEND_ROOT', tmp_path)
    monkeypatch.setattr(importer, 'RAW_ROOT', tmp_path / 'raw')
    monkeypatch.setattr(importer, 'STORAGE_ROOT', tmp_path / 'storage')
    raw = tmp_path / 'raw'
    raw.mkdir()
    (raw/'labels.tsv').write_text('sample_id\tGroup\nCRR1\tAD\nCRR2\tNC\n', encoding='utf-8')
    # Input order deliberately differs from the shared sample index.
    (raw/'matrix.tsv').write_text('Sample\tCRR1__bin\nCRR2\t7\nCRR1\t4\n', encoding='utf-8')
    (raw/'lengths.tsv').write_text('MAG\tlength_bp\nCRR1__bin\t1000\n', encoding='utf-8')
    (raw/'manifest.tsv').write_text('Sample\tR1\tR2\tCoverMLabel\nCRR2\tx\ty\t2\nCRR1\tx\ty\t1\n', encoding='utf-8')
    (raw/'mapping.tsv').write_text('Sample\tMapped\tUnmapped\nCRR2\t7\t93\nCRR1\t4\t96\n', encoding='utf-8')
    config = {'key': 'cohort-a', 'name': 'A', 'projectAccession': 'PROJECT', 'studyAccession': 'STUDY',
              'modules': {'samples': {'parser': 'samples', 'required': True, 'files': {'labels': 'raw/labels.tsv'}},
                          'abundance': {'parser': 'coverm', 'required': True, 'mappedColumn': 'Mapped', 'unmappedColumn': 'Unmapped',
                                        'files': {k: 'raw/'+v+'.tsv' for k, v in {'matrix': 'matrix', 'lengths': 'lengths', 'manifest': 'manifest', 'mapping': 'mapping'}.items()}},
                          'taxonomy': {'parser': 'gtdbtk', 'files': {'bacteria': 'raw/missing.tsv'}}}}
    manifest = tmp_path/'manifest.json'
    manifest.write_text(json.dumps({'cohorts': [config]}), encoding='utf-8')
    repository.load_release.cache_clear()
    yield raw, manifest, config
    repository.load_release.cache_clear()
    database.dispose_engine()


def test_import_is_idempotent_and_runtime_survives_unmounted_raw(source_cohort):
    raw, manifest, _ = source_cohort
    first = importer.import_cohort('cohort-a', manifest)
    again = importer.import_cohort('cohort-a', manifest)
    assert first['release'] == again['release']
    assert len(repository.list_releases('cohort-a')) == 1
    assert repository.list_releases('cohort-a')[0]['isCurrent'] is True
    data = load_mag_dataset('cohort-a')
    assert data.matrix.tolist() == [[4], [7]]
    assert data.samples[0]['disease'] == 'AD'
    assert data.samples[0]['age'] is None
    assert overview(data, MagScope())['options']['ageMin'] is None
    assert overview(data, MagScope())['provenance']['cohort'] == {
        'name': 'A', 'projectAccession': 'PROJECT', 'studyAccession': 'STUDY'}
    assert data.modules['taxonomy']['status'] == 'not_provided'
    raw.rename(raw.with_name('unmounted'))
    repository.load_release.cache_clear()
    assert load_mag_dataset('cohort-a').matrix.tolist() == [[4], [7]]
    # No delivery package directory or fixed cohort dimensions were needed.
    assert not (manifest.parent/'ADMetaData').exists()


def test_failed_required_import_preserves_published_release(source_cohort):
    raw, manifest, _ = source_cohort
    published = importer.import_cohort('cohort-a', manifest)['release']
    (raw/'matrix.tsv').write_text('Sample\tCRR1__bin\nCRR2\t7\nCRR1\t99\n', encoding='utf-8')
    with pytest.raises(MagDataError):
        importer.import_cohort('cohort-a', manifest)
    assert repository.release_record('cohort-a')['release_key'] == published
    with database.connect() as conn:
        assert conn.execute("SELECT COUNT(*) AS n FROM cohort_import_jobs WHERE status='failed'").fetchone()['n'] == 1


def test_mapping_refresh_runs_after_publish_without_failing_the_import(source_cohort, monkeypatch, caplog):
    from app.services import gmrepo_mapping_service

    _, manifest, _ = source_cohort
    seen = []

    def refresh(*, source_kind, source_revision):
        with database.connect() as conn:
            job = conn.execute('SELECT status FROM cohort_import_jobs WHERE release_key = ?', (source_revision,)).fetchone()
        seen.append((source_kind, source_revision, job['status']))
        raise OSError('simulated mapping store failure')

    monkeypatch.setattr(gmrepo_mapping_service, 'refresh_published_mappings', refresh)
    validated = importer.import_cohort('cohort-a', manifest, publish=False)
    assert validated['release'] is None and not seen
    published = importer.import_cohort('cohort-a', manifest)['release']
    assert seen == [('mag', published, 'published')]
    assert repository.release_record('cohort-a')['release_key'] == published
    assert 'GMrepo mapping refresh failed' in caplog.text


def test_release_pins_metadata_and_rejects_wrong_cohort(source_cohort):
    raw, manifest, config = source_cohort
    first = importer.import_cohort('cohort-a', manifest)['release']
    (raw/'metadata.csv').write_text('sample_id,disease,Age,Gender,HPC_Batch\nCRR1,AD,81,M,A\nCRR2,NC,72,F,B\n', encoding='utf-8')
    config['modules']['samples']['files']['metadata'] = 'raw/metadata.csv'
    manifest.write_text(json.dumps({'cohorts': [config]}), encoding='utf-8')
    second = importer.import_cohort('cohort-a', manifest)['release']
    assert first != second
    assert load_mag_dataset('cohort-a', first).samples[0]['age'] is None
    assert load_mag_dataset('cohort-a', second).samples[0]['age'] == 81
    with pytest.raises(MagDataError):
        load_mag_dataset('another-cohort', second)


def test_invalid_optional_artifact_does_not_disable_abundance(source_cohort):
    raw, manifest, config = source_cohort
    (raw/'bad.tsv').write_text('wrong\theader\n1\t2\n', encoding='utf-8')
    config['modules']['taxonomy']['files'] = {'bacteria': 'raw/bad.tsv', 'archaea': 'raw/bad.tsv'}
    manifest.write_text(json.dumps({'cohorts': [config]}), encoding='utf-8')
    result = importer.import_cohort('cohort-a', manifest)
    assert result['modules']['taxonomy']['status'] == 'invalid'
    assert overview(load_mag_dataset('cohort-a'), MagScope())['capabilities']['taxonomy'] is False


def test_crosswalk_release_preserves_historical_capabilities_and_quarantines_taxid_conflicts(source_cohort):
    raw, manifest, config = source_cohort
    old_release = importer.import_cohort('cohort-a', manifest)['release']
    accession = 'GCF_123456789.2'
    classification = 'd__Bacteria;p__Bacteroidota;c__Bacteroidia;o__Bacteroidales;f__Bacteroidaceae;g__Bacteroides;s__Bacteroides uniformis'
    header = 'user_genome\tclassification\tclassification_method\tclosest_genome_reference\n'
    (raw / 'bac.tsv').write_text(header + f'CRR1__bin\t{classification}\tANI\t{accession}\n', encoding='utf-8')
    (raw / 'arc.tsv').write_text(header, encoding='utf-8')
    (raw / 'r232.json').write_text('{"database_version":"r232","version":"2.7.2"}', encoding='utf-8')
    representatives = raw / 'crosswalk.tsv'
    representatives.write_text(
        'MAG_ID\tgtdb_classification\tgtdb_reference_accession\tgtdb_reference_source_field\tgtdb_reference_ani\t'
        'gtdb_reference_af\treference_ncbi_taxid\tncbi_species_taxid\tncbi_taxonomy\tmapping_status\n'
        f'CRR1__bin\t{classification}\t{accession}\tclosest_genome_reference\t99\t0.8\t820\t820\t{classification}\t'
        'ncbi_species_taxid_not_observed_in_reads\n', encoding='utf-8')
    reference = raw / 'references.tsv'
    reference_header = 'normalized_accession\taccession\tncbi_taxid\tncbi_species_taxid\tncbi_taxonomy\tmetadata_source\n'
    reference_row = f'{accession}\tRS_{accession}\t820\t820\t{classification}\tbac120_metadata_r232.tsv.gz\n'
    reference.write_text(reference_header + reference_row, encoding='utf-8')
    config['modules']['taxonomy']['files'] = {'bacteria': 'raw/bac.tsv', 'archaea': 'raw/arc.tsv', 'run': 'raw/r232.json'}
    archive = {key: {'file': path.name, 'sha256': importer.sha256(path)}
               for key, path in [('representatives', representatives), ('references', reference)]}
    config['modules']['crosswalk'] = {
        'parser': 'ncbi_crosswalk',
        'files': {'representatives': 'raw/crosswalk.tsv', 'references': 'raw/references.tsv', 'gtdb_run': 'raw/r232.json'},
        'archiveSources': archive, 'tool': {'databaseRelease': 'r232'},
    }
    manifest.write_text(json.dumps({'cohorts': [config]}), encoding='utf-8')
    published = importer.import_cohort('cohort-a', manifest)
    assert published['modules']['crosswalk']['status'] == 'ready'
    assert not load_mag_dataset('cohort-a', old_release).crosswalk
    data = load_mag_dataset('cohort-a', published['release'])
    assert overview(data, MagScope())['capabilities']['crosswalk']
    assert crosswalk_page(data, MagScope())['ncbiLineageStatusCounts'] == {'verified': 1}
    assert data.crosswalk[0]['gtdbReferenceAccession'] == accession
    assert data.crosswalk[0]['ncbiGenus'] == 'Bacteroides'

    reference.write_text(reference_header + reference_row.replace('\t820\t820', '\t821\t821'), encoding='utf-8')
    invalid = importer.import_cohort('cohort-a', manifest)
    assert invalid['modules']['crosswalk']['status'] == 'invalid'
    assert not load_mag_dataset('cohort-a', invalid['release']).crosswalk
    archive['references']['sha256'] = importer.sha256(reference)
    manifest.write_text(json.dumps({'cohorts': [config]}), encoding='utf-8')
    conflict = importer.import_cohort('cohort-a', manifest)
    conflicted = load_mag_dataset('cohort-a', conflict['release']).crosswalk[0]
    assert conflicted['ncbiLineageStatus'] == 'conflict'
    assert conflicted['mappingStatus'] == 'ncbi_species_taxid_not_observed_in_reads'
    assert data.crosswalk[0]['ncbiLineageStatus'] == 'verified'


def test_bgc_zero_is_different_from_absent_results(tmp_path):
    path = tmp_path/'MAG_A'/'regions.js'
    path.parent.mkdir()
    path.write_text('var recordData = [{"seq_id":"c1","regions":[]}];\n', encoding='utf-8')
    parsed, report = parse_bgc({'result': path}, {'abundance': {'mag_ids': ['MAG_A', 'MAG_B']}}, {})
    states = {r['magId']: r for r in parsed['bgc_status']}
    assert states['MAG_A']['status'] == 'success' and states['MAG_A']['regionCount'] == 0
    assert states['MAG_B']['status'] == 'not_provided' and states['MAG_B']['regionCount'] is None
    assert report['status'] == 'partial'


def test_tree_cannot_silently_introduce_foreign_mags(tmp_path):
    path = tmp_path/'treefile'
    path.write_text('(MAG_A:0.1,FOREIGN:0.2);', encoding='utf-8')
    with pytest.raises(MagDataError):
        parse_trees({'tree': path}, {'abundance': {'mag_ids': ['MAG_A']}}, {})


def test_script_methods_are_pinned_without_execution_claims(source_cohort):
    raw, manifest, config = source_cohort
    script = raw / 'quality.sh'
    script.write_text('#!/bin/sh\nexit 99\n', encoding='utf-8')
    config['modules']['methodology'] = {'parser': 'script_methods', 'files': {'quality': 'raw/quality.sh'}}
    manifest.write_text(json.dumps({'cohorts': [config]}), encoding='utf-8')
    result = importer.import_cohort('cohort-a', manifest)
    report = result['modules']['methodology']
    assert report['status'] == 'ready'
    assert report['scope'] == 'collected-script-methods'
    assert report['scripts']['quality']['sha256'] == importer.sha256(script)
    original = repository.artifact_info(report['revision'])['sources']
    assert repository.release_sources(result['release'])['methodology']['files'] == original
    script.write_text('#!/bin/sh\nexit 0\n', encoding='utf-8')
    assert repository.artifact_info(report['revision'])['sources'] == original
    assert repository.release_sources(result['release'])['methodology']['files'] == original


def test_drep_input_quality_must_match_checkm2_and_cluster_members(tmp_path):
    files = {}
    contents = {
        'clusters': 'genome,secondary_cluster,threshold,cluster_method,comparison_algorithm,primary_cluster\nCRR1__a.fa,1_1,0.05,average,fastANI,1\nCRR1__b.fa,1_1,0.05,average,fastANI,1\n',
        'winners': 'genome,cluster,score\nCRR1__a.fa,1_1,90\n',
        'comparisons': 'reference,querry,ani,alignment_coverage\nCRR1__a.fa,CRR1__a.fa,1,1\nCRR1__a.fa,CRR1__b.fa,0.97,0.8\n',
        'input_quality': 'genome,completeness,contamination\nCRR1__b.fa,80,2\nCRR1__a.fa,95,1\n',
        'script_quality': 'genome,completeness,contamination\nCRR1__a.fa,95,1\nCRR1__b.fa,80,2\n',
        'input_filtered': 'Name\tCompleteness\tContamination\nCRR1__a\t95\t1\nCRR1__b\t80\t2\n',
        'input_list': '/server/CRR1__a.fa\n/server/CRR1__b.fa\n',
    }
    for name, content in contents.items():
        files[name] = tmp_path / (name + ('.tsv' if name == 'input_filtered' else '.csv'))
        files[name].write_text(content, encoding='utf-8')
    deps = {'samples': {'samples': [{'sampleId': 'CRR1', 'sampleName': 'sample', 'accession': 'CRR1',
                                    'disease': 'AD', 'sourceGroup': 'AD', 'batch': '1'}]},
            'quality': {'quality': [{'magId': 'CRR1__a', 'completenessPercent': 95, 'contaminationPercent': 1},
                                    {'magId': 'CRR1__b', 'completenessPercent': 80, 'contaminationPercent': 2}]},
            'abundance': {'mag_ids': ['CRR1__a']}}
    _, report = parse_drep(files, deps, {})
    assert report['inputVerification'] == {'input_quality': 2, 'script_quality': 2, 'input_list': 2, 'input_filtered': 2}
    files['input_quality'].write_text(contents['input_quality'].replace('80,2', '81,2'), encoding='utf-8')
    with pytest.raises(MagDataError, match='input quality values equal CheckM2'):
        parse_drep(files, deps, {})
    files['input_quality'].write_text(contents['input_quality'].replace('CRR1__b.fa', 'CRR1__foreign.fa'), encoding='utf-8')
    with pytest.raises(MagDataError, match='input MAG IDs equal Cdb members'):
        parse_drep(files, deps, {})
