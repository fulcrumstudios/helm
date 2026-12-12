import type { ReactNode } from 'react';

function renderInlineCodeOnly(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    const token = match[0];
    parts.push(
      <code
        key={key++}
        className="rounded surface-subtle px-1.5 py-0.5 font-mono-tabular text-[11px] font-normal text-blue-600 dark:text-blue-300"
      >
        {token.slice(1, -1)}
      </code>
    );
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  // Matches **bold**, `code`, or plain text safely without dangerouslySetInnerHTML
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-bold text-ink">
          {renderInlineCodeOnly(token.slice(2, -2))}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="rounded surface-subtle px-1.5 py-0.5 font-mono-tabular text-[11px] text-blue-600 dark:text-blue-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export function SimpleMarkdown({ content }: { content: string }) {
  const blocks = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-xs leading-relaxed text-ink-secondary">
      {blocks.map((block, bIdx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
          return (
            <pre
              key={bIdx}
              className="overflow-x-auto rounded-xl bg-slate-950 text-slate-100 p-3 font-mono-tabular text-[11px] border border-slate-800"
            >
              <code>{inner}</code>
            </pre>
          );
        }

        const lines = block.split('\n');
        const elements: ReactNode[] = [];
        let listItems: string[] = [];
        let listOrdered = false;

        const flushList = (keyPrefix: string) => {
          if (listItems.length === 0) return;
          const Tag = listOrdered ? 'ol' : 'ul';
          elements.push(
            <Tag
              key={keyPrefix}
              className={`${
                listOrdered ? 'list-decimal' : 'list-disc'
              } pl-5 space-y-1`}
            >
              {listItems.map((item, idx) => (
                <li key={idx}>{renderInline(item)}</li>
              ))}
            </Tag>
          );
          listItems = [];
        };

        lines.forEach((rawLine, lIdx) => {
          const line = rawLine.trim();
          if (!line) {
            flushList(`${bIdx}-l-${lIdx}`);
            return;
          }

          if (/^[-*_]{3,}$/.test(line)) {
            flushList(`${bIdx}-hr-${lIdx}`);
            elements.push(<hr key={`${bIdx}-${lIdx}`} className="border-hairline my-2" />);
          } else if (line.startsWith('### ')) {
            flushList(`${bIdx}-h3-${lIdx}`);
            elements.push(
              <h4 key={`${bIdx}-${lIdx}`} className="text-xs font-extrabold text-ink pt-1.5">
                {renderInline(line.slice(4))}
              </h4>
            );
          } else if (line.startsWith('## ')) {
            flushList(`${bIdx}-h2-${lIdx}`);
            elements.push(
              <h3 key={`${bIdx}-${lIdx}`} className="text-sm font-extrabold text-ink pt-2">
                {renderInline(line.slice(3))}
              </h3>
            );
          } else if (/^[-*•]\s+/.test(line)) {
            if (listItems.length > 0 && listOrdered) flushList(`${bIdx}-sw-${lIdx}`);
            listOrdered = false;
            listItems.push(line.replace(/^[-*•]\s+/, ''));
          } else if (/^\d+\.\s+/.test(line)) {
            if (listItems.length > 0 && !listOrdered) flushList(`${bIdx}-sw-${lIdx}`);
            listOrdered = true;
            listItems.push(line.replace(/^\d+\.\s+/, ''));
          } else {
            flushList(`${bIdx}-p-${lIdx}`);
            elements.push(<p key={`${bIdx}-${lIdx}`}>{renderInline(line)}</p>);
          }
        });

        flushList(`${bIdx}-end`);
        return <div key={bIdx} className="space-y-1.5">{elements}</div>;
      })}
    </div>
  );
}
