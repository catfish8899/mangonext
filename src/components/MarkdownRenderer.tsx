import { useState, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import {
  oneDark,
  oneLight,
} from "react-syntax-highlighter/dist/esm/styles/prism";
import "./MarkdownRenderer.css";

interface MarkdownRendererProps {
  /** 要渲染的 Markdown 文本 */
  content: string;
  /** 是否使用紧凑模式（多回答面板内字体更小） */
  compact?: boolean;
}

/** 判断当前是否为深色主题 */
function isDarkTheme(): boolean {
  const theme = document.documentElement.getAttribute("data-theme");
  if (theme === "dark") return true;
  if (theme === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  return false;
}

/** 代码块组件：带语言标签 + 复制按钮 + 语法高亮 */
function CodeBlock({
  language,
  value,
}: {
  language: string;
  value: string;
}) {
  const [copied, setCopied] = useState(false);
  const dark = isDarkTheme();

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [value]);

  return (
    <div className="md-code-block">
      {/* 代码块头部：语言标签 + 复制按钮 */}
      <div className="md-code-block__header">
        <span className="md-code-block__lang">{language || "code"}</span>
        <button
          className="md-code-block__copy"
          onClick={handleCopy}
          title="复制代码"
        >
          {copied ? "✓ 已复制" : "复制"}
        </button>
      </div>
      {/* 语法高亮代码区 */}
      <SyntaxHighlighter
        style={dark ? oneDark : oneLight}
        language={language || "text"}
        PreTag="div"
        customStyle={{
          margin: 0,
          borderRadius: 0,
          background: "transparent",
          fontSize: "13px",
          lineHeight: "1.5",
        }}
        codeTagProps={{
          style: { fontFamily: '"Cascadia Code", "Fira Code", "Consolas", monospace' },
        }}
      >
        {value}
      </SyntaxHighlighter>
    </div>
  );
}

/** Markdown 渲染组件：支持 GFM 语法 + 彩色代码块高亮 */
export default function MarkdownRenderer({
  content,
  compact = false,
}: MarkdownRendererProps) {
  return (
    <div className={`md-renderer ${compact ? "md-renderer--compact" : ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          /* 代码块 / 行内代码 */
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
            const codeStr = String(children).replace(/\n$/, "");
            /* 有语言标记或多行 → 代码块 */
            if (match || codeStr.includes("\n")) {
              return (
                <CodeBlock
                  language={match ? match[1] : ""}
                  value={codeStr}
                />
              );
            }
            /* 行内代码 */
            return (
              <code className="md-inline-code" {...props}>
                {children}
              </code>
            );
          },
          /* 链接在新窗口打开 */
          a({ href, children }) {
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="md-link"
              >
                {children}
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
