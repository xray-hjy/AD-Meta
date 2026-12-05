"""Storage for rebuildable, release-scoped GMrepo mappings."""

from sqlalchemy import CheckConstraint, Column, MetaData, String, Table

metadata = MetaData()

subject_mappings = Table(
    "gmrepo_subject_mappings",
    metadata,
    Column("source_kind", String(16), primary_key=True),
    Column("source_release_key", String(64), primary_key=True),
    Column("reference_fingerprint", String(64), primary_key=True),
    Column("mapping_rule_version", String(32), primary_key=True),
    Column("subject_id", String(160), primary_key=True),
    Column("mapping_status", String(32), nullable=False),
    Column("reference_genus_id", String(64)),
    Column("reason_code", String(64)),
    CheckConstraint(
        "(mapping_status = 'mapped' AND reference_genus_id IS NOT NULL) OR "
        "(mapping_status IN ('no_reference_match', 'needs_review') AND reference_genus_id IS NULL)",
        name="ck_gmrepo_mapping_target",
    ),
    mysql_engine="InnoDB",
    mysql_charset="utf8mb4",
    mysql_collate="utf8mb4_bin",
)
