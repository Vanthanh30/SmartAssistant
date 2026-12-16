export function assertCitationSnapshot(citation,current) {
  const sameContent = typeof current.noi_dung === 'string' && typeof citation.noi_dung_ngu_canh === 'string' && (
    citation.scopeSnapshot
      ? current.sourceFingerprint === citation.scopeSnapshot && Number.isInteger(citation.excerptOffset) &&
        citation.excerptOffset >= 0 &&
        current.noi_dung.slice(citation.excerptOffset, citation.excerptOffset + citation.noi_dung_ngu_canh.length) === citation.noi_dung_ngu_canh
      : current.noi_dung === citation.noi_dung_ngu_canh
  );
  if(String(current.ma_tai_lieu)!==String(citation.ma_tai_lieu)||String(current.ma_doan_tai_lieu)!==String(citation.ma_doan_tai_lieu)||!sameContent)throw new Error('Nội dung nguồn đã thay đổi sau lượt trả lời này. Vui lòng đối chiếu đoạn trích đã lưu trong lịch sử.');
}

export function storedMediaCitation(block, citations) {
  const source = block.source;
  const citation = citations.find(c => c.ma_tai_lieu === source?.ma_tai_lieu && c.ma_doan_tai_lieu === source?.ma_doan_tai_lieu);
  if (!citation) return null;
  const trang_bat_dau = block.cloudImage?.page || source.trang_bat_dau;
  const trang_ket_thuc = block.cloudImage?.page || source.trang_ket_thuc;
  if (trang_bat_dau < citation.trang_bat_dau || trang_ket_thuc > citation.trang_ket_thuc || trang_bat_dau > trang_ket_thuc) return null;
  return { ...citation, trang_bat_dau, trang_ket_thuc };
}
