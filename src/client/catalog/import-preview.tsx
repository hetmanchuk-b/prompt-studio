import { useState } from "react";
import type {
  ImportIssue,
  ImportPreview,
} from "../../shared/catalog-import.js";
import type { Messages } from "../messages.js";

export function issueReason(
  reason:
    ImportIssue["reason"] | "header" | "syntax" | "encoding" | "record-limit",
  m: Messages,
) {
  return {
    columns: m.catalogIssueColumns,
    name: m.catalogIssueName,
    category: m.catalogIssueCategory,
    count: m.catalogIssueCount,
    conflict: m.catalogIssueConflict,
    unknown: m.catalogIssueUnknown,
    self: m.catalogIssueSelf,
    header: m.catalogIssueHeader,
    syntax: m.catalogIssueSyntax,
    encoding: m.catalogIssueEncoding,
    "record-limit": m.catalogIssueRecordLimit,
  }[reason];
}

function Counts({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <div>
      <h4 className="font-medium mb-2">{title}</h4>
      <dl aria-label={title} className="catalog-counts">
        {rows.map(([label, count]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt>{label}</dt>
            <dd className="tabular-nums">{count.toLocaleString("en-US")}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function PreviewPanel({
  preview,
  issuesPath,
  messages: m,
}: {
  preview: ImportPreview;
  issuesPath: string;
  messages: Messages;
}) {
  const [issues, setIssues] = useState(preview.issues);
  const hasMore =
    issues.length < preview.tags.rejected + preview.pairs.rejected;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function loadMore() {
    setError(false);
    setLoading(true);
    try {
      const response = await fetch(`${issuesPath}/${issues.length}`);
      if (!response.ok) throw new Error();
      const next: ImportIssue[] = await response.json();
      setIssues((previous) => [...previous, ...next]);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  const { tags, pairs } = preview;
  return (
    <>
      <p className="catalog-help">{m.catalogSummary}</p>
      <dl className="catalog-package">
        <dt>{m.catalogSource}</dt>
        <dd>
          {preview.source} ·{" "}
          {preview.replace ? m.catalogComplete : m.catalogPartial}
        </dd>
      </dl>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <Counts
          title={m.catalogStageTags}
          rows={[
            [m.catalogTotal, tags.total],
            [m.catalogNew, tags.new],
            [m.catalogUpdated, tags.updated],
            [m.catalogUnchanged, tags.unchanged],
            [m.catalogDuplicate, tags.duplicate],
            [m.catalogRejected, tags.rejected],
            [m.catalogOutdated, tags.outdated],
          ]}
        />
        <Counts
          title={m.catalogStagePairs}
          rows={[
            [m.catalogTotal, pairs.total],
            [m.catalogAccepted, pairs.accepted],
            [m.catalogDuplicate, pairs.duplicate],
            [m.catalogRejected, pairs.rejected],
            [m.catalogCovered, pairs.covered],
          ]}
        />
      </div>
      {preview.retireBlocked && (
        <p className="catalog-help">{m.catalogRetireBlocked}</p>
      )}
      {preview.clearsPairs && (
        <p className="catalog-help">{m.catalogClearsPairs}</p>
      )}
      {pairs.accepted > 0 && (
        <p className="catalog-help">{m.catalogReplacesPairs}</p>
      )}
      {issues.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            {m.catalogIssues}
          </summary>
          <div className="mt-2 max-h-64 overflow-auto">
            <table className="catalog-issues">
              <thead>
                <tr>
                  <th>{m.catalogFile}</th>
                  <th>{m.catalogRow}</th>
                  <th>{m.catalogReason}</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((issue, index) => (
                  <tr key={index}>
                    <td>
                      {issue.file === "tags"
                        ? m.catalogStageTags
                        : m.catalogStagePairs}
                    </td>
                    <td>{issue.row}</td>
                    <td>{issueReason(issue.reason, m)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {m.catalogIssuesFailed}
            </p>
          )}
          {hasMore && (
            <button
              className="btn mt-2"
              disabled={loading}
              onClick={() => void loadMore()}
            >
              {m.catalogMoreIssues}
            </button>
          )}
        </details>
      )}
    </>
  );
}
