import React from "react";

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-indigo-700"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function FormattedText({ text }: { text: string }) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length > 0) {
      elements.push(
        <ul
          key={`${keyPrefix}-ul`}
          className="my-2 list-disc space-y-1 pl-5 text-slate-700"
        >
          {listItems.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>,
      );
      listItems = [];
    }
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trimEnd();
    if (/^[-*]\s+/.test(line.trim())) {
      listItems.push(line.trim().replace(/^[-*]\s+/, ""));
      return;
    }
    if (/^\d+\.\s+/.test(line.trim())) {
      listItems.push(line.trim().replace(/^\d+\.\s+/, ""));
      return;
    }

    flushList(`line-${index}`);

    if (!line.trim()) {
      return;
    }

    if (line.startsWith("### ")) {
      elements.push(
        <h4
          key={index}
          className="mt-4 mb-1.5 text-sm font-bold tracking-tight text-slate-900"
        >
          {renderInline(line.slice(4))}
        </h4>,
      );
    } else if (line.startsWith("## ")) {
      elements.push(
        <h3
          key={index}
          className="mt-4 mb-1.5 text-base font-bold tracking-tight text-slate-900"
        >
          {renderInline(line.slice(3))}
        </h3>,
      );
    } else if (line.startsWith("# ")) {
      elements.push(
        <h2
          key={index}
          className="mt-4 mb-2 text-lg font-bold tracking-tight text-slate-900"
        >
          {renderInline(line.slice(2))}
        </h2>,
      );
    } else {
      elements.push(
        <p key={index} className="my-1.5 leading-relaxed text-slate-700">
          {renderInline(line)}
        </p>,
      );
    }
  });

  flushList("final");

  return <div className="text-sm">{elements}</div>;
}
