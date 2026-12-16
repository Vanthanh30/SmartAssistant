import { Button } from "../../components/ui/Button.jsx";
import { localInput, when } from "./dates.js";
import { studyWeekLabel } from "./chatPlan.js";

export function AvailabilityAlternatives({ alternatives = [], onAccept }) {
  if (!alternatives.length) return null;
  return (
    <section aria-label="Gợi ý buổi học thay thế">
      <strong>Gợi ý điều chỉnh lịch</strong>
      {alternatives.map((option) => (
        <div key={`${option.kind}:${option.week}`}>
          <p>
            {option.kind === "next-week"
              ? `Chuyển toàn bộ kế hoạch sang tuần ${studyWeekLabel(option.week)}:`
              : "Có thể bổ sung các buổi sau trong cùng tuần, giữ nguyên thời lượng:"}
          </p>
          <ul>
            {option.slots.map((slot) => (
              <li key={`${slot.ma_mon_hoc}:${slot.bat_dau_luc}`}>
                {when(slot.bat_dau_luc)} – {localInput(slot.ket_thuc_luc).slice(11)}
              </li>
            ))}
          </ul>
          <p>
            Các khung giờ này không trùng giờ bận hoặc lịch đã lưu. Bạn cần xác
            nhận mình có thể học vào các giờ này.
          </p>
          <Button variant="primary" onClick={() => onAccept(option)}>
            {option.kind === "next-week"
              ? "Đồng ý chuyển kế hoạch sang tuần sau"
              : "Đồng ý bổ sung buổi học"}
          </Button>
        </div>
      ))}
    </section>
  );
}
