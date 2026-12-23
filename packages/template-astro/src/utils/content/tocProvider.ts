/** Core TOC provider: heading extraction for post pages. */
import { buildTocItems } from './toc';
import { extractHeadings } from './chronicleMarkdown';

export function provideToc(ctx: { post?: any; content?: string }): any[] {
  const post = ctx.post;
  if (post && Array.isArray(post.toc) && post.toc.length > 0) {
    return buildTocItems('', true, post.toc);
  }
  const content = ctx.content || post?.content || '';
  return content ? extractHeadings(content) : [];
}
