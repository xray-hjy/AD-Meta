"""Mapping outcomes stored for a fixed source and GMrepo reference release."""

from typing import Literal

MappingStatus = Literal["mapped", "no_reference_match", "needs_review"]
