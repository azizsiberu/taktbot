import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Code2, Copy, ExternalLink, Eye, FileText } from 'lucide-react';
import { highlightCode } from '../lib/shiki';

const FILE_EXT_REGEX =
  /\.(md|markdown|mdx|txt|log|json|jsonc|csv|tsv|yml|yaml|toml|xml|html|htm|css|scss|js|jsx|ts|tsx|mjs|cjs|py|go|rs|java|c|cpp|h|php|rb|sh|bash|ps1|sql|pdf|png|jpg|jpeg|webp|gif|svg|diff|ini)$/i;

function extractTextFromChildren(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractTextFromChildren).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props?: { children?: React.ReactNode } }).props;
    return extractTextFromChildren(props?.children);
  }
  return '';
}

function safeUrlTransform(url: string): string {
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html')
  ) {
    return '';
  }
  // Preserve file:// and relative workspace paths so our custom <a> handler can open FileViewerModal
  return trimmed;
}

function resolveWorkspaceLinkRef(href: string | undefined, label: string): string | null {
  const rawHref = (href ?? '').trim();
  const cleanLabel = label.trim();

  // 1. Explicit file:// URI
  if (rawHref.toLowerCase().startsWith('file://')) {
    return rawHref;
  }

  // 2. Empty href or same-origin root (e.g. broken [2026-11-30-sketsaemas-batch-1.md](http://localhost:5173/))
  if (cleanLabel && FILE_EXT_REGEX.test(cleanLabel)) {
    if (!rawHref || rawHref === '#' || rawHref === '/') {
      return cleanLabel;
    }
    try {
      const parsed = new URL(rawHref);
      const isLocalOrigin =
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        (typeof window !== 'undefined' && parsed.origin === window.location.origin);
      if (isLocalOrigin && (parsed.pathname === '/' || parsed.pathname === '')) {
        return cleanLabel;
      }
    } catch {
      // Not an absolute URL -> handled as relative path below
    }
  }

  // 3. Relative path (not http/https/mailto/tel/#anchor)
  if (
    rawHref &&
    !/^(https?:|mailto:|tel:|#)/i.test(rawHref)
  ) {
    return rawHref;
  }

  return null;
}

function isRenderableHtmlBlock(language: string | undefined, code: string): boolean {
  const lang = (language ?? '').toLowerCase();
  if (lang !== 'html' && lang !== 'htm' && lang !== 'svg') return false;
  const trimmed = code.trim();
  return trimmed.includes('<') && trimmed.includes('>');
}

function wrapHtmlForPreview(language: string | undefined, code: string): string {
  const lang = (language ?? '').toLowerCase();
  if (lang === 'svg' && !/<!doctype|<html/i.test(code)) {
    return `<!doctype html><html><head><meta charset="utf-8"/><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:#0d0d0d;}svg{max-width:100%;max-height:100%;}</style></head><body>${code}</body></html>`;
  }
  return code;
}

function CodeBlock({
  language,
  code,
  defaultCodeOnly = false,
}: {
  language?: string;
  code: string;
  defaultCodeOnly?: boolean;
}) {
  const canPreviewHtml = !defaultCodeOnly && isRenderableHtmlBlock(language, code);
  const [mode, setMode] = useState<'preview' | 'code'>(canPreviewHtml ? 'preview' : 'code');
  const [html, setHtml] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (mode !== 'code') return;
    let active = true;
    void highlightCode(code, language).then((rendered) => {
      if (active && rendered) setHtml(rendered);
    });
    return () => {
      active = false;
    };
  }, [code, language, mode]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleOpenInTab = () => {
    const doc = wrapHtmlForPreview(language, code);
    const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="my-3 overflow-hidden rounded-[8px] border border-[rgba(255,255,255,0.09)] bg-[#0E0E0E]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(255,255,255,0.08)] bg-[#131313] px-3 py-1.5">
        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-[11px] uppercase tracking-[0.04em] text-[#7A7A7A]">
            {language || 'text'}
          </span>
          {canPreviewHtml && (
            <div className="flex items-center rounded-[5px] border border-[rgba(255,255,255,0.08)] bg-[#0C0C0C] p-0.5 font-mono-tabular text-[10.5px]">
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 transition-colors ${
                  mode === 'preview'
                    ? 'bg-[#222222] text-[#F4F4F4]'
                    : 'text-[#7A7A7A] hover:text-[#CCCCCC]'
                }`}
              >
                <Eye className="h-3 w-3" strokeWidth={1.6} />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('code')}
                className={`inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 transition-colors ${
                  mode === 'code'
                    ? 'bg-[#222222] text-[#F4F4F4]'
                    : 'text-[#7A7A7A] hover:text-[#CCCCCC]'
                }`}
              >
                <Code2 className="h-3 w-3" strokeWidth={1.6} />
                <span>Code</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          {canPreviewHtml && (
            <button
              type="button"
              onClick={handleOpenInTab}
              title="Buka preview di tab baru"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 font-mono-tabular text-[11px] text-[#8E8E8E] transition-colors hover:bg-[#1E1E1E] hover:text-[#F4F4F4]"
            >
              <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
              <span>Open</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono-tabular text-[11px] text-[#8E8E8E] transition-colors hover:bg-[#1E1E1E] hover:text-[#F4F4F4]"
          >
            {copied ? (
              <Check className="h-3 w-3 text-[#5FA777]" strokeWidth={1.5} />
            ) : (
              <Copy className="h-3 w-3" strokeWidth={1.5} />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {mode === 'preview' && canPreviewHtml ? (
        <iframe
          srcDoc={wrapHtmlForPreview(language, code)}
          title={`${language || 'html'} preview`}
          sandbox="allow-scripts allow-forms allow-popups allow-modals"
          className="h-[440px] w-full resize-y border-0 bg-white"
        />
      ) : html ? (
        <div className="takt-shiki" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <pre className="m-0 overflow-x-auto bg-[#0E0E0E] px-4 py-3.5 font-mono-tabular text-[12.5px] leading-[1.55] text-[#DCDCDC]">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

export function MarkdownRenderer({
  content,
  onOpenFile,
  defaultCodeOnly = false,
}: {
  content: string;
  onOpenFile?: (fileRef: string, label?: string) => void;
  defaultCodeOnly?: boolean;
}) {
  return (
    <div className="takt-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrlTransform}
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
            return <CodeBlock language={match?.[1]} code={text} defaultCodeOnly={defaultCodeOnly} />;
          },
          a({ href, children }) {
            const label = extractTextFromChildren(children);
            const fileRef = onOpenFile ? resolveWorkspaceLinkRef(href, label) : null;

            if (fileRef && onOpenFile) {
              return (
                <button
                  type="button"
                  onClick={() => onOpenFile(fileRef, label || fileRef)}
                  title={`Buka "${label || fileRef}" di Document Viewer`}
                  className="mx-0.5 inline-flex items-center gap-1.5 rounded-[7px] border border-[rgba(66,133,244,0.35)] bg-[rgba(66,133,244,0.12)] px-2 py-0.5 align-baseline font-mono-tabular text-[12.5px] font-medium text-[#8AC4FF] no-underline transition-colors hover:border-[rgba(66,133,244,0.65)] hover:bg-[rgba(66,133,244,0.22)] hover:text-white"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                  <span className="max-w-[320px] truncate">{children}</span>
                </button>
              );
            }

            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-[#7CC8FF] underline decoration-[rgba(124,200,255,0.4)] underline-offset-2 hover:text-[#A6DAFF]"
              >
                <span>{children}</span>
                <ExternalLink className="inline h-3 w-3 opacity-70" strokeWidth={1.6} />
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
