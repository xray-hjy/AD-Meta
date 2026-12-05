import { useState } from 'react';
import DataTableViewport, { QUERY_TABLE_PAGE_SIZE } from './DataTableViewport';
import PaginationControls from './PaginationControls';

/** Paginate the current chart's records without dropping rows from its data model. */
export default function ClientDataTable({ rows, renderRow, children, ariaLabel, footer = null, pageSize = QUERY_TABLE_PAGE_SIZE }) {
  const [selection, setSelection] = useState({ rows, page: 1 });
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = selection.rows === rows ? Math.min(selection.page, pageCount) : 1;
  const offset = (page - 1) * pageSize;
  return (
    <DataTableViewport
      ariaLabel={ariaLabel}
      footer={footer}
      resizable
      pageKey={page}
      pagination={<PaginationControls
        page={page}
        pageCount={pageCount}
        onPageChange={next => setSelection({ rows, page: next })}
        ariaLabel={`${ariaLabel}分页`}
      />}
    >
      {children}
      <tbody>{rows.slice(offset, offset + pageSize).map((row, index) => renderRow(row, offset + index))}</tbody>
    </DataTableViewport>
  );
}
