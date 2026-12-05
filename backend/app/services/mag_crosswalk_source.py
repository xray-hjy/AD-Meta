"""Validate archived GTDB–NCBI identifiers against the current GTDB-Tk output."""
import json
from collections import Counter

from app.services.mag_source_adapters import index, number, require, rows


def accession(value):
    return value.removeprefix('RS_').removeprefix('GB_') if value not in {'', 'N/A'} else ''


def parse_crosswalk(files, dependencies, spec):
    path = files['crosswalk']
    archived = index(rows(path), 'MAG_ID', path)
    representatives = {row['magId'] for row in dependencies['taxonomy']['taxonomy']}
    require(archived and archived.keys() <= representatives, path, 'crosswalk IDs belong to current representatives')
    current = index((row for kind in ('bacteria', 'archaea') for row in rows(files[kind])),
                    'user_genome', path)
    require(current.keys() == representatives, path, 'GTDB-Tk input covers current representative set')
    release = json.loads(files['run'].read_text(encoding='utf-8'))['database_version'].lower()
    metadata = index(rows(files['metadata']), 'normalized_accession', files['metadata'])
    statuses = {'matched_exact_ncbi_species_taxid', 'ncbi_species_taxid_not_observed_in_reads', 'no_gtdb_reference'}
    result = []
    for mid, row in archived.items():
        gtdb = current[mid]
        genome = accession(gtdb['closest_genome_reference'])
        placement = accession(gtdb['closest_placement_reference'])
        expected_reference = genome or placement
        expected_field = 'closest_genome_reference' if genome else 'closest_placement_reference' if placement else ''
        reference = accession(row['gtdb_reference_accession'])
        status = row['mapping_status']
        require(row['gtdb_classification'] == gtdb['classification'] and reference == expected_reference
                and row['gtdb_reference_source_field'] == expected_field, mid, 'current GTDB classification and reference')
        require(status in statuses, mid, 'known crosswalk status')
        taxid = row['ncbi_species_taxid']
        if reference:
            ncbi = metadata[reference]
            require(ncbi['metadata_source'].lower().endswith(f'_metadata_{release}.tsv.gz')
                    and taxid.isascii() and taxid.isdecimal() and int(taxid) > 0
                    and taxid == ncbi['ncbi_species_taxid']
                    and row['ncbi_taxonomy'] == ncbi['ncbi_taxonomy']
                    and row['reference_ncbi_taxid'] == ncbi['ncbi_taxid']
                    and row['ncbi_organism_name'] == ncbi['ncbi_organism_name'], mid,
                    'reference accession agrees with NCBI identifiers and lineage in matching GTDB release')
            expected_kraken = taxid if status == 'matched_exact_ncbi_species_taxid' else ''
            require(status != 'no_gtdb_reference' and row['kraken_species_id'] == expected_kraken, mid,
                    'Bracken observation status agrees with TaxID')
        else:
            require(status == 'no_gtdb_reference' and not any(row[field] for field in (
                'reference_ncbi_taxid', 'ncbi_species_taxid', 'ncbi_organism_name', 'ncbi_taxonomy',
                'kraken_species_id', 'kraken_species_name', 'kraken_mpa_species_label')), mid,
                'unresolved reference carries no NCBI or Bracken assignment')
        result.append({
            'magId': mid, 'gtdbSpecies': row['gtdb_species'] or None,
            'gtdbClassification': row['gtdb_classification'], 'gtdbReferenceAccession': reference or None,
            'gtdbReferenceSourceField': expected_field or None,
            'gtdbReferenceAni': number(row['gtdb_reference_ani'], mid, maximum=100, optional=True),
            'gtdbReferenceAf': number(row['gtdb_reference_af'], mid, maximum=1, optional=True),
            'gtdbClassificationMethod': row['gtdb_classification_method'] or None,
            'referenceNcbiTaxid': row['reference_ncbi_taxid'] or None, 'ncbiSpeciesTaxid': taxid or None,
            'ncbiOrganismName': row['ncbi_organism_name'] or None, 'ncbiTaxonomy': row['ncbi_taxonomy'] or None,
            'krakenSpeciesId': row['kraken_species_id'] or None, 'krakenSpeciesName': row['kraken_species_name'] or None,
            'krakenMpaSpeciesLabel': row['kraken_mpa_species_label'] or None,
            'mappingMethod': row['mapping_method'] or None, 'mappingLevel': row['mapping_level'] or None,
            'mappingConfidence': row['mapping_confidence'] or None, 'mappingStatus': status,
        })
    return {'crosswalk': result}, {
        'status': 'ready' if archived.keys() == representatives else 'partial',
        'magCount': len(result), 'statusCounts': dict(Counter(row['mappingStatus'] for row in result)),
        'observationScope': 'Archived Bracken cohort; independent of the current MetaPhlAn species matrix.',
        'tool': {'name': 'GTDB–NCBI crosswalk', 'databaseRelease': release},
    }
