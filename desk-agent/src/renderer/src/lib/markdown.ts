import DOMPurify from 'dompurify'
import MarkdownIt from 'markdown-it'

const markdown = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true
})

export function renderMarkdown(source: string): string {
    const rawHtml = markdown.render(source)
    return DOMPurify.sanitize(rawHtml, {
        USE_PROFILES: { html: true }
    })
}