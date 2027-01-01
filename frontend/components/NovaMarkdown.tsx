import React, { useState } from 'react';
import ReactMarkdown, { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { Check, Copy } from 'lucide-react';

// Ollie's answers, formatted: headings, lists, tables, code with a copy button, and maths.

const CodeBlock: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked */ }
  };
  return (
    <div className="my-3 overflow-hidden rounded-[20px] bg-field">
      <div className="flex items-center justify-between pl-4 pr-1.5 pt-1.5 text-[15px] text-muted">
        <span>{language || 'Code'}</span>
        <button type="button" onClick={copy} className="flex h-10 items-center gap-2 rounded-full px-3 hover:text-ink" aria-label="Copy code">
          {copied ? <Check className="h-[18px] w-[18px]" strokeWidth={1.75} /> : <Copy className="h-[18px] w-[18px]" strokeWidth={1.75} />}{copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 pb-4 pt-1 text-[15px] leading-relaxed"><code className="font-mono">{code}</code></pre>
    </div>
  );
};

const components: Components = {
  h1: ({ children }) => <h3 className="mb-1.5 mt-5 text-[20px] first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 className="mb-1.5 mt-5 text-[20px] first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mb-1 mt-4 font-medium first:mt-0">{children}</h4>,
  h4: ({ children }) => <h4 className="mb-1 mt-3 font-medium first:mt-0">{children}</h4>,
  p: ({ children }) => <p className="my-2.5 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-2.5 list-disc space-y-1.5 pl-5 marker:text-muted">{children}</ul>,
  ol: ({ children }) => <ol className="my-2.5 list-decimal space-y-1.5 pl-6 marker:text-muted">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  strong: ({ children }) => <strong>{children}</strong>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{children}</a>,
  blockquote: ({ children }) => <blockquote className="my-3 border-l-[3px] border-line pl-4 text-muted">{children}</blockquote>,
  hr: () => <hr className="my-4 border-line" />,
  table: ({ children }) => <div className="my-3 overflow-x-auto"><table className="w-full border-collapse text-left text-[16px]">{children}</table></div>,
  th: ({ children }) => <th className="border-b border-line py-2 pr-4 font-medium">{children}</th>,
  td: ({ children }) => <td className="border-b border-line py-2 pr-4 align-top">{children}</td>,
  code: ({ className, children }) => {
    const text = String(children ?? '');
    const language = /language-(\w+)/.exec(className ?? '')?.[1];
    if (language || text.includes('\n')) return <CodeBlock language={language ?? ''} code={text.replace(/\n$/, '')} />;
    return <code className="rounded-md bg-field px-1.5 py-0.5 font-mono text-[15px]">{children}</code>;
  },
  pre: ({ children }) => <>{children}</>,
};

export const NovaMarkdown: React.FC<{ text: string }> = ({ text }) => (
  <div className="nova-markdown min-w-0 [overflow-wrap:anywhere] [&_.katex-display]:my-3 [&_.katex-display]:overflow-x-auto [&_.katex]:text-[1.05em]">
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={components}>
      {text}
    </ReactMarkdown>
  </div>
);

export default NovaMarkdown;
