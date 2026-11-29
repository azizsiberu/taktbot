import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';
import { highlightCode } from '../lib/shiki';

function CodeBlock({ language, code }: { language?: string; code: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    void highlightCode(code, language).then((rendered) => {
      if (active && rendered) setHtml(rendered);
    });
    return () => {
      active = false;
    };
  }, [code, language]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0E0E0E]">
      <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.08)] bg-[#131313] px-3 py-1.5">
        <span className="font-mono-tabular text-[11px] uppercase tracking-[0.04em] text-[#7A7A7A]">
          {language || 'text'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono-tabular text-[11px] text-[#8E8E8E] transition-colors hover:bg-[#1E1E1E] hover:text-[#F4F4F4]"
        >
          {copied ? <Check className="h-3 w-3 text-[#5FA777]" strokeWidth={1.5} /> : <Copy className="h-3 w-3" strokeWidth={1.5} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      {html ? (
        <div className="takt-shiki" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <pre className="m-0 overflow-x-auto bg-[#0E0E0E] px-4 py-3.5 font-mono-tabular text-[12.5px] leading-[1.55] text-[#DCDCDC]">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

export function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="takt-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre({ children }) {
            return <>{children}</>;
          },
          code({ className, children }) {
            const match = /language-([\w-]+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');
            if (!isBlock) {
              return <code className="inline-code">{children}</code>;
            }
            return <CodeBlock language={match?.[1]} code={text} />;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
