import { AnswerText } from './AnswerText.jsx';
import { exampleTextBlocks } from './examplePresentation.js';

function ExampleText({ text }) {
  return exampleTextBlocks(text).map((part, index) => (
    <div key={index} className="answer-example-step">
      {part.text && <p><AnswerText text={part.text} /></p>}
      {part.expression && <p className="answer-example-expression">{part.expression}</p>}
    </div>
  ));
}

export function ExampleAnswer({ items }) {
  return (
    <section className="answer-examples" aria-label="Ví dụ minh họa">
      {items.map((item, index) => (
        <article className="answer-example" key={index}>
          <h4 className="answer-example-title">Ví dụ {index + 1}</h4>
          <div className="answer-example-statement">
            <span className="answer-example-label">Nội dung</span>
            <ExampleText text={item.text} />
          </div>
          {item.explanation.trim() && (
            <div className="answer-example-explanation">
              <span className="answer-example-label">Giải thích</span>
              <ExampleText text={item.explanation} />
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
