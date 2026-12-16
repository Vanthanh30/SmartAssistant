import { Link, Navigate } from 'react-router-dom';
import { ArrowUpRight, BookOpen, Files, Layers, Sparkles, Upload, Quote, History, UserRound, ShieldCheck, Info } from 'lucide-react';
import { Brand } from '../components/Brand.jsx';
import { useAuth } from './auth/useAuth.js';

const features = [
  { icon: BookOpen, title: 'Môn học của riêng bạn', description: 'Tạo, tìm và chỉnh sửa môn học để tổ chức PDF theo chủ đề.' },
  { icon: Files, title: 'Nguồn PDF trong tầm tay', description: 'Tải tài liệu, theo dõi xử lý và mở bản gốc trong không gian môn học.' },
  { icon: Quote, title: 'Hỏi và kiểm tra nguồn', description: 'Hỏi nội dung trong PDF, mở trang trích dẫn để đối chiếu câu trả lời.' },
  { icon: Layers, title: 'Quiz và flashcard', description: 'Ôn nhớ câu nguyên văn bằng điền từ. Làm quiz từng câu, xem kết quả và nguồn sau khi nộp.' },
  { icon: History, title: 'Tiếp nối việc học', description: 'Xem lại hội thoại, tiếp tục hỏi đáp và xem các lần làm quiz đã lưu.' },
  { icon: UserRound, title: 'Hồ sơ cá nhân', description: 'Cập nhật tên và ảnh đại diện trong tài khoản học tập của bạn.' },
];
const steps = [
  { icon: BookOpen, title: 'Tạo môn học', description: 'Đăng ký hoặc đăng nhập, vào Môn học của tôi và chọn Tạo môn học.' },
  { icon: Upload, title: 'Tải PDF và chờ sẵn sàng', description: 'Mở môn học, chọn Tải PDF. Đợi trạng thái Sẵn sàng trước khi dùng tài liệu để hỏi hoặc tạo bộ học.' },
  { icon: Quote, title: 'Đặt câu hỏi, mở nguồn', description: 'Hỏi một ý cụ thể trong phần Hỏi đáp. Chọn trích dẫn để mở đúng trang PDF; chuyển sang Quiz & flashcard khi muốn ôn tập.' },
];
export function LandingPage() {
  const { data: auth } = useAuth();
  if (auth?.user) {
    return <Navigate to={auth.user.vai_tro === 'admin' ? '/admin/dashboard' : '/app/overview'} replace />;
  }
  return <div className="landing-page">
    <a className="skip-link" href="#landing-main">Đến nội dung chính</a>
    <header className="landing-header"><Brand/><nav aria-label="Điều hướng giới thiệu"><a href="#getting-started">Cách bắt đầu</a><a href="#study-features">Tính năng</a><Link to="/login">Đăng nhập</Link><Link className="button-link" to="/register">Tạo tài khoản <ArrowUpRight size={17} aria-hidden="true"/></Link></nav></header>
    <main id="landing-main" className="landing-content" tabIndex={-1}>
      <section className="landing-hero" aria-labelledby="landing-title"><span className="eyebrow"><Sparkles size={17} aria-hidden="true"/> KHÔNG GIAN HỌC THÔNG MINH</span><h1 id="landing-title">Tài liệu của bạn.<br/><span>Cách học của bạn.</span></h1><p>Từ những trang PDF đến một buổi học có trọng tâm.<br/>Tổ chức nguồn, hỏi điều chưa rõ và ôn lại kiến thức trong cùng một môn học.</p><div className="landing-hero-actions"><Link className="button-link" to="/register">Bắt đầu với tài liệu của bạn <ArrowUpRight size={18} aria-hidden="true"/></Link><a className="landing-secondary-link" href="#getting-started">Xem cách sử dụng</a></div><p className="landing-hero-note">Dành cho PDF có lớp văn bản. Luôn đối chiếu câu trả lời với tài liệu gốc.</p></section>
      <section id="getting-started" className="landing-section" aria-labelledby="getting-started-title"><span className="eyebrow">BẮT ĐẦU TỪ NGUỒN CỦA BẠN</span><h2 id="getting-started-title">Ba bước cho buổi học đầu tiên</h2><ol className="landing-steps">{steps.map(({icon: Icon,title,description},index)=><li key={title}><span className="landing-step-number">0{index+1}</span><Icon size={23} aria-hidden="true"/><h3>{title}</h3><p>{description}</p></li>)}</ol></section>
      <section id="study-features" className="landing-section" aria-labelledby="study-features-title"><span className="eyebrow">KHÔNG GIAN HỌC TẬP</span><h2 id="study-features-title">Một nơi để hiểu và ôn lại</h2><p className="landing-section-intro">Nguồn tài liệu dùng chung cho hai khu vực: Hỏi đáp và Quiz & flashcard.</p><div className="landing-features">{features.map(({icon: Icon,title,description})=><article key={title}><Icon size={28} aria-hidden="true"/><h3>{title}</h3><p>{description}</p></article>)}</div></section>
      <section className="landing-section landing-boundaries" aria-labelledby="landing-boundaries-title"><div><Info size={25} aria-hidden="true"/><h2 id="landing-boundaries-title">Biết giới hạn để học hiệu quả hơn</h2><ul><li>PDF có lớp văn bản, tối đa 20 MB mỗi file; hạn mức thực tế hiển thị khi tải lên.</li><li>Chưa hỗ trợ OCR cho bản scan, Word hoặc phân tích hình ảnh/đồ thị. Bảng và công thức có thể trích xuất thiếu; mở PDF gốc để xem định dạng.</li><li>Quiz và flashcard tạo bằng quy tắc, không cần OpenAI key: tối đa 10 mục mỗi lượt, lấy mẫu tối đa32 đoạn/PDF phân tầng theo vị trí/trang, không bảo đảm bao phủ mọi trang. Không đủ câu phù hợp sẽ yêu cầu giảm số lượng hoặc chọn thêm nguồn.</li><li>Chưa có câu hỏi suy luận tự động, lịch nhắc học, chia sẻ môn học hay sơ đồ tri thức.</li></ul></div><div><ShieldCheck size={25} aria-hidden="true"/><h2>Dữ liệu được dùng như thế nào?</h2><p>Hỏi đáp, quiz và flashcard xử lý nội bộ từ PDF, không gọi OpenAI và không cần OpenAI API key. Hỏi đáp truy hồi đoạn liên quan bằng ST/FAISS và trích nội dung tài liệu.</p><p>Nếu tài liệu thiếu căn cứ, hệ thống thông báo rõ và không chuyển sang kiến thức chung. Mở trang nguồn để kiểm tra nội dung, bảng và công thức.</p><p>PDF và avatar tải lên dùng Cloudinary khi hệ thống đã cấu hình dịch vụ. Mỗi tài khoản có môn học và lịch sử riêng; quản trị viên có quyền quản lý người dùng và tài liệu.</p><p>Câu trả lời có thể thiếu hoặc chưa đúng. Trích dẫn giúp bạn kiểm tra, không bảo đảm mọi nội dung đều chính xác.</p></div></section>
      <section className="landing-section landing-faq" aria-labelledby="landing-faq-title"><h2 id="landing-faq-title">Trước khi bắt đầu</h2><details><summary>PDF đã tải lên nhưng chưa hỏi được?</summary><p>Chờ trạng thái Sẵn sàng. Nếu tài liệu báo lỗi hoặc không có lớp văn bản, kiểm tra thông báo trong nguồn và tải PDF hợp lệ. Hệ thống chưa có OCR.</p></details><details><summary>Tôi cần cung cấp API key để ôn tập không?</summary><p>Không cần OpenAI API key. Hỏi đáp trích nội dung PDF bằng truy hồi nội bộ; quiz/flashcard tạo bằng quy tắc. Hệ thống không trả lời bằng kiến thức ngoài tài liệu.</p></details><details><summary>Vì sao chưa tạo đủ số câu yêu cầu?</summary><p>Không phải mọi đoạn đều phù hợp làm câu hỏi. Hãy giảm số câu, chọn PDF có văn bản rõ hoặc thêm tài liệu; hệ thống không tự bịa câu để đủ số lượng.</p></details></section>
      <section className="landing-start" aria-labelledby="landing-start-title"><h2 id="landing-start-title">Bắt đầu từ môn học đầu tiên</h2><p>Chuẩn bị một PDF có văn bản, tạo tài khoản và xây không gian học của bạn.</p><Link className="button-link" to="/register">Tạo tài khoản <ArrowUpRight size={18} aria-hidden="true"/></Link><Link to="/login">Đã có tài khoản? Đăng nhập</Link></section>
    </main><footer className="landing-footer"><Brand/><p>Học từ nguồn của bạn. Kiểm tra lại những điều quan trọng.</p><a href="#landing-main">Về đầu trang</a></footer>
  </div>;
}
