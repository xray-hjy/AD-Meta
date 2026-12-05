"""Index published species and MAG mappings against the installed GMrepo snapshot."""

from __future__ import annotations

import argparse
import json

from app.services.gmrepo_mapping_service import refresh_published_mappings


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-kind", choices=("species", "mag"), default="")
    parser.add_argument("--source-revision", default="", help="Published species revision key or MAG release key.")
    args = parser.parse_args()
    if bool(args.source_kind) != bool(args.source_revision):
        parser.error("--source-kind and --source-revision must be supplied together")

    result = refresh_published_mappings(source_kind=args.source_kind, source_revision=args.source_revision)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
