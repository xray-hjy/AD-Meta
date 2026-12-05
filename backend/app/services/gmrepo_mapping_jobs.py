"""Best-effort mapping refresh after a main analysis publication or API startup."""

from __future__ import annotations

import logging

from app.services.gmrepo_service import GmrepoDataError

logger = logging.getLogger("ad_meta.gmrepo.mapping")


def refresh_mappings_if_available(*, source_kind: str = "", source_revision: str = "") -> dict[str, int] | None:
    try:
        from app.services.gmrepo_mapping_service import refresh_published_mappings

        result = refresh_published_mappings(source_kind=source_kind, source_revision=source_revision)
    except GmrepoDataError as exc:
        logger.warning("Deferred GMrepo mapping refresh for %s %s: %s", source_kind or "all sources", source_revision, exc)
        return None
    except Exception:
        # The main publication has already committed. A reference or index failure can be retried independently.
        logger.warning("GMrepo mapping refresh failed for %s %s", source_kind or "all sources", source_revision, exc_info=True)
        return None
    logger.info("Refreshed GMrepo mappings: %s", result)
    return result
