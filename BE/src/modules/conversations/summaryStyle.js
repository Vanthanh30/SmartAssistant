export const SUMMARY_STYLE_RULES = [
  'Bản tóm tắt chỉ diễn giải lý thuyết bằng lời: khái niệm, bản chất, ý nghĩa của định luật, quan hệ giữa các đại lượng và điều kiện áp dụng mà nguồn nêu rõ.',
  'Không viết phương trình, biểu thức tính toán, chuỗi dấu/ký hiệu toán học, LaTeX, mã công thức hay chèn ảnh công thức. Với công thức, diễn đạt quan hệ và ý nghĩa bằng câu ngắn có căn cứ; không chỉ xóa công thức rồi bỏ mất ý kiến thức. Không suy diễn ý nghĩa từ công thức hỏng hoặc ký hiệu không đọc chắc chắn.',
  'Giữ số liệu, mốc thời gian và đơn vị khi cần hiểu lý thuyết. Chia ý theo chủ đề với tiêu đề ngắn và gạch đầu dòng dễ đọc. Không yêu cầu có công thức khi kiểm chứng độ bao phủ của bản tóm tắt.',
].join(' ');

// Check only generated prose. Original evidence must retain its exact symbols.
// Plain numbers, units, chemical names and currency amounts remain valid prose.
export function isTheorySummary(text) {
  return (
    typeof text === 'string' &&
    !/\$[^$\n]+\$(?!\d)|\\[()[\]]|\\(?:frac|dfrac|tfrac|sqrt|sum|int|prod|lim|text|mathrm|mathbf|Delta|delta|alpha|beta|gamma|theta|lambda|mu|rho|sigma|omega|Omega|cdot|times|circ|left|right|begin|end|over|pm|leq|geq)\b|[=≈∝∫∑∏√]|!\[[^\]]*\]\(|<img\b/iu.test(
      text,
    )
  );
}
