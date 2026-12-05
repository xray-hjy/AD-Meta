"""Add a derived GMrepo mapping index for published analysis objects."""

from alembic import op
from app.core.gmrepo_mapping_schema import subject_mappings

revision = "20261130_01"
down_revision = "20261020_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    subject_mappings.create(op.get_bind())


def downgrade() -> None:
    subject_mappings.drop(op.get_bind())
