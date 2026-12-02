import { AnswerContent } from "../chat/AnswerContent.jsx";
import { lessonTopicText } from "./lessonTopicText.js";

export function LessonTopics({ topics = [] }) {
  return (
    <ol className="session-knowledge-list" aria-label="Kiến thức cần nắm">
      {topics.map((topic, index) => {
        const content = lessonTopicText(topic.content);
        return (
          <li key={index} className="session-knowledge-item">
            <span className="session-knowledge-number" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <div className="session-knowledge-body">
              <h4>{topic.title}</h4>
              {content ? (
                <AnswerContent blocks={[{ id: `topic-${index}`, type: "paragraph", text: content }]} />
              ) : (
                <p className="session-knowledge-hint">
                  Đọc phần này trong tài liệu và ghi lại các ý chính.
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
