import React, { useState } from 'react';
import ReactMarkdown, { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { Check, Copy } from 'lucide-react';

// Nova's answers, formatted: headings, lists, tables, code with a copy button, and maths.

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
    <div className="my-3 overflow-hidden rounded-lg border border-gray-200 dark:border-white/[.08]">
      <div className="flex items-center justify-between bg-gray-50 px-3 py-1.5 text-[11px] text-gray-500 dark:bg-white/[.04] dark:text-gray-400">
        <span className="font-mono">{language || 'code'}</span>
        <button onClick={copy} className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-gray-200/60 hover:text-gray-800 dark:hover:bg-white/[.08] dark:hover:text-white" aria-label="Copy code">
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto bg-white p-3 text-[12px] leading-relaxed dark:bg-black/20"><code className="font-mono text-gray-800 dark:text-gray-100">{code}</code></pre>
    </div>
  );
};

const components: Components = {
  h1: ({ children }) => <h3 className="mb-1.5 mt-4 text-[14px] font-semibold text-gray-900 first:mt-0 dark:text-white">{children}</h3>,
  h2: ({ children }) => <h3 className="mb-1.5 mt-4 text-[14px] font-semibold text-gray-900 first:mt-0 dark:text-white">{children}</h3>,
  h3: ({ children }) => <h4 className="mb-1 mt-3.5 text-[13.5px] font-semibold text-gray-900 first:mt-0 dark:text-white">{children}</h4>,
  h4: ({ children }) => <h4 className="mb-1 mt-3 text-[13px] font-semibold text-gray-900 first:mt-0 dark:text-white">{children}</h4>,
  p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5 marker:text-gray-400">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5 marker:text-gray-500">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-gray-900 dark:text-white">{children}</strong>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-primary-600 underline underline-offset-2 dark:text-primary-400">{children}</a>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-2 border-gray-300 pl-3 text-gray-600 dark:border-white/20 dark:text-gray-400">{children}</blockquote>,
  hr: () => <hr className="my-3 border-gray-200 dark:border-white/[.08]" />,
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-lg border border-gray-200 dark:border-white/[.08]">
      <table className="w-full border-collapse text-left text-[12.5px]">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-gray-50 dark:bg-white/[.04]">{children}</thead>,
  th: ({ children }) => <th className="border-b border-gray-200 px-3 py-2 font-semibold text-gray-900 dark:border-white/[.08] dark:text-white">{children}</th>,
  td: ({ children }) => <td className="border-b border-gray-100 px-3 py-2 align-top last:border-b-0 dark:border-white/[.05]">{children}</td>,
  code: ({ className, children }) => {
    const text = String(children ?? '');
    const language = /language-(\w+)/.exec(className ?? '')?.[1];
    if (language || text.includes('\n')) return <CodeBlock language={language ?? ''} code={text.replace(/\n$/, '')} />;
    return <code className="rounded bg-gray-100 px-1 py-0.5 font-mono text-[12px] text-gray-800 dark:bg-white/[.08] dark:text-gray-100">{children}</code>;
  },
  pre: ({ children }) => <>{children}</>,
};

export const NovaMarkdown: React.FC<{ text: string }> = ({ text }) => (
  <div className="nova-markdown text-[13.5px] leading-relaxed text-gray-800 dark:text-gray-200 [&_.katex-display]:my-3 [&_.katex-display]:overflow-x-auto [&_.katex]:text-[1.05em]">
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={components}>
      {text}
    </ReactMarkdown>
  </div>
);

export default NovaMarkdown;
