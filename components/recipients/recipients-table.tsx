"use client";

import { useQuery } from "@tanstack/react-query";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import type { RecipientSummary } from "@/lib/recipients/serialize";

type RecipientListResponse = {
  items: RecipientSummary[];
  total: number;
  page: number;
  pageSize: number;
};

const columns: ColumnDef<RecipientSummary>[] = [
  {
    accessorKey: "name",
    header: "Name",
    cell: ({ row }) => (
      <Link
        href={`/recipients/${row.original.id}`}
        className="inline-flex min-h-10 min-w-10 items-center py-2 font-medium underline-offset-4 hover:underline sm:min-h-0 sm:min-w-0 sm:py-0"
      >
        {row.original.name}
      </Link>
    ),
  },
  {
    accessorKey: "shortForm",
    header: "Short form",
    cell: ({ row }) => row.original.shortForm || "—",
  },
  { accessorKey: "gstin", header: "GSTIN" },
  { accessorKey: "city", header: "City" },
  { accessorKey: "state", header: "State" },
  { accessorKey: "phone", header: "Phone" },
];

export function RecipientsTable({ initialData }: { initialData?: RecipientListResponse }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const deferredSearch = useDeferredValue(search);

  const query = useQuery({
    queryKey: ["recipients", deferredSearch, page],
    initialData: !deferredSearch && page === 1 ? initialData : undefined,
    queryFn: async (): Promise<RecipientListResponse> => {
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (deferredSearch) {
        params.set("search", deferredSearch);
      }
      const response = await fetch(`/api/recipients?${params.toString()}`);
      const payload = (await response.json()) as RecipientListResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not load recipients");
      }
      return payload;
    },
  });

  const table = useReactTable({
    data: query.data?.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount: Math.ceil((query.data?.total ?? 0) / (query.data?.pageSize ?? 20)),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Input
          className="max-w-sm"
          placeholder="Search name, GSTIN or email"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
      </div>
      <FieldError message={query.isError ? "Could not load recipients." : null} />
      <div className="overflow-x-auto rounded-[12px] border border-border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-panel text-left text-xs uppercase tracking-[0.06em] text-muted-foreground">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th key={header.id} className="px-4 py-3 font-medium">
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                onClick={() => router.push(`/recipients/${row.original.id}`)}
                className="group cursor-pointer border-t transition-colors hover:bg-[var(--table-hover)]"
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-4 py-3">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {table.getRowModel().rows.length === 0 && !query.isPending && (
              <tr>
                <td colSpan={columns.length} className="px-4 py-6 text-center text-muted-foreground">
                  No recipients found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {query.data?.total ?? 0} recipient(s)
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || query.isPending}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!query.data || page >= table.getPageCount() || query.isPending}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
