'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { useDiaryContext } from '@/contexts/DiaryContext';
import { Eye, Lock } from 'lucide-react';
import { privateCommentBody, splitPrivateBlocks } from '@shared/diary/private';

type MarkdownNode = { type: string; value?: string; children?: MarkdownNode[]; data?: Record<string, unknown> };

// A private passage inside a sentence reaches the renderer as a comment node,
// which it would drop. Turn it into a marked span so the author still sees it.
function remarkInlinePrivate() {
  const visit = (node: MarkdownNode) => {
    node.children?.forEach((child, index) => {
      const body = child.type === 'html' && child.value ? privateCommentBody(child.value) : null;
      if (body === null) return visit(child);
      node.children![index] = {
        type: 'privateInline',
        data: { hName: 'span', hProperties: { className: 'private-inline', title: 'Private: not on the public site' } },
        children: [{ type: 'text', value: body }],
      };
    });
  };
  return visit;
}

function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkInlinePrivate]} rehypePlugins={[rehypeHighlight]}>
      {children}
    </ReactMarkdown>
  );
}

export function MarkdownPreview() {
  const { currentContent, selectedDate } = useDiaryContext();

  // Remove label ID comments from preview (but keep visible label display)
  const previewContent = currentContent.replace(/<!--\s*label-ids:.*?-->\n/g, '');

  if (!selectedDate) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-50">
        <p className="text-gray-500">Preview will appear here</p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-white">
      {/* Header */}
      <div className="px-4 py-3 border-b border-gray-200">
        <h2 className="text-lg font-semibold text-gray-900 flex items-center">
          <Eye className="w-5 h-5 mr-2" />
          Preview
        </h2>
      </div>

      {/* Preview content */}
      <div className="flex-1 overflow-y-auto p-4">
        {previewContent.trim() === '' ? (
          <p className="text-gray-400 italic">Nothing to preview yet...</p>
        ) : (
          <article className="prose prose-sm prose-slate max-w-none prose-headings:font-semibold prose-h1:text-2xl prose-h2:text-xl prose-h3:text-lg [&_.private-inline]:rounded [&_.private-inline]:bg-amber-100 [&_.private-inline]:px-1 [&_.private-inline]:text-amber-900">
            {splitPrivateBlocks(previewContent).map((segment, index) =>
              segment.private ? (
                <section key={index} className="my-4 rounded-md border border-amber-300 bg-amber-50 px-3 pb-1 pt-2">
                  <p className="not-prose mb-1 flex items-center text-xs font-medium text-amber-800">
                    <Lock className="mr-1 h-3 w-3" />
                    Private: not on the public site
                  </p>
                  <Markdown>{segment.text}</Markdown>
                </section>
              ) : (
                <Markdown key={index}>{segment.text}</Markdown>
              )
            )}
          </article>
        )}
      </div>
    </div>
  );
}
