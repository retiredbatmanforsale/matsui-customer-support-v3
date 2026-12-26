import { Children, cloneElement, isValidElement } from "react";
import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MarkdownMessageProps {
  content: string;
}

function renderCitationBadges(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === "string") {
      return child.split(/(\[D\d+\])/g).map((part, index) =>
        /^\[D\d+\]$/.test(part) ? (
          <span
            className="source-citation"
            aria-label={`Source reference ${part.slice(1, -1)}`}
            key={`${part}-${index}`}
          >
            {part}
          </span>
        ) : (
          part
        )
      );
    }

    if (
      isValidElement<{ children?: ReactNode }>(child) &&
      child.props.children !== undefined
    ) {
      return cloneElement(child, undefined, renderCitationBadges(child.props.children));
    }

    return child;
  });
}

export default function MarkdownMessage({
  content,
}: MarkdownMessageProps) {
  return (
    <div className="markdown-message">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ node: _node, children, ...props }) => (
            <p {...props}>{renderCitationBadges(children)}</p>
          ),
          li: ({ node: _node, children, ...props }) => (
            <li {...props}>{renderCitationBadges(children)}</li>
          ),
          th: ({ node: _node, children, ...props }) => (
            <th {...props}>{renderCitationBadges(children)}</th>
          ),
          td: ({ node: _node, children, ...props }) => (
            <td {...props}>{renderCitationBadges(children)}</td>
          ),
          a: ({ node: _node, href, children, ...props }) => (
            <a
              {...props}
              href={href}
              target={href?.startsWith("http") ? "_blank" : undefined}
              rel={href?.startsWith("http") ? "noopener noreferrer" : undefined}
            >
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
