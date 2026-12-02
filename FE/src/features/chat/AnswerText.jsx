// Render a small, safe set of inline text styles. React escapes all text;
// generated HTML is never inserted into the conversation.
export function AnswerText({ text = '' }) {
  return text.split(/(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`)/gu).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('__') && part.endsWith('__')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    return part;
  });
}

export function AnswerListItem({ text }) {
  const label = splitAnswerLabel(text);
  if (!label) return <AnswerText text={text} />;
  return <><strong className="answer-item-title"><AnswerText text={label.title} /></strong>
    {label.body && <span className={`answer-item-body${isStandaloneExpression(label.body) ? ' answer-pattern' : ''}`}><AnswerText text={label.body} /></span>}</>;
}
import { isStandaloneExpression, splitAnswerLabel } from './answerFormat.js';

