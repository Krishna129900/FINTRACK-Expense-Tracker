import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function FinGMarkdown({ content, isDark }) {
  const primaryText = isDark ? "text-[#F8FAFC]" : "text-[#0F172A]";
  const mutedText = isDark ? "text-[#94A3B8]" : "text-[#64748B]";
  const tableBorder = isDark ? "border-slate-700" : "border-slate-200";
  const tableHeaderBg = isDark ? "bg-slate-800/80" : "bg-slate-200/70";
  const rowHover = isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-100/80";

  return (
    <div className={`text-[13px] leading-relaxed space-y-2 break-words ${primaryText}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h3 className={`text-sm font-bold mt-2 mb-1 ${primaryText}`}>
              {children}
            </h3>
          ),
          h2: ({ children }) => (
            <h4 className={`text-[13.5px] font-bold mt-2 mb-1 ${primaryText}`}>
              {children}
            </h4>
          ),
          h3: ({ children }) => (
            <h5 className={`text-[13px] font-semibold mt-1.5 mb-0.5 ${primaryText}`}>
              {children}
            </h5>
          ),
          p: ({ children }) => <p className="leading-relaxed">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-bold">{children}</strong>
          ),
          ul: ({ children }) => (
            <ul className="list-disc pl-4 space-y-1">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-4 space-y-1">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote
              className={`border-l-2 border-[#10B981] pl-3 italic ${mutedText}`}
            >
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div
              className={`my-2 overflow-x-auto rounded-xl border ${tableBorder}`}
            >
              <table className="w-full border-collapse text-left text-xs">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className={tableHeaderBg}>{children}</thead>
          ),
          th: ({ children }) => (
            <th
              className={`px-2.5 py-2 font-semibold border-b ${tableBorder} whitespace-nowrap`}
            >
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className={`px-2.5 py-1.5 border-b ${tableBorder} last:border-b-0`}>
              {children}
            </td>
          ),
          tr: ({ children }) => <tr className={rowHover}>{children}</tr>,
          code: ({ children }) => (
            <span className="font-mono font-semibold text-[#10B981]">
              {children}
            </span>
          ),
          hr: () => <hr className={`my-2 border-t ${tableBorder}`} />,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
