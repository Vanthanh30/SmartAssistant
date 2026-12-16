import { StoredFormulaImage } from './StoredFormulaImage.jsx';
import { lazy, Suspense, useState, useCallback } from "react";
import { answerBlocks } from "./answerBlocks.js";
import { formatAnswerBlocks } from './answerFormat.js';
import { formulaGroups } from "./formulaGroups.js";
import { AnswerText, AnswerListItem } from './AnswerText.jsx';
import { storedMediaCitation } from './citationSnapshot.js';
import { ComparisonTable } from './ComparisonTable.jsx';
import { SourceTable } from './SourceTable.jsx';
const FormulaImage = lazy(() =>
  import("./FormulaImage.jsx").then((module) => ({
    default: module.FormulaImage,
  })),
);

export function AnswerContent({ content, blocks, citations = [], onCitation }) {
  const [regions,setRegions]=useState({});
  const [readyCrops, setReadyCrops] = useState({});
  const onCropReady = useCallback((key, ready) => setReadyCrops(previous =>
    previous[key] === ready ? previous : { ...previous, [key]: ready }), []);
  const onRegion=useCallback((id,region)=>setRegions(previous=>JSON.stringify(previous[id])===JSON.stringify(region)?previous:{...previous,[id]:region}),[]);
  const ordered = formatAnswerBlocks(
    blocks?.length ? blocks :
    answerBlocks(content).map((block, index) => {
      const anchor = block.text || block.items?.join("\n") || "";
      const compact = (text) => text.normalize("NFC").replace(/\s/gu, "");
      const matches = citations.filter((citation) =>
        compact(citation.noi_dung_ngu_canh || "").includes(compact(anchor)),
      );
      // Old messages have no verified per-formula offsets. Unique snapshot matching only.
      const citation = matches.length === 1 ? matches[0] : null;
      return {
        ...block,
        id: `legacy-${index}`,
        type: block.type === "formula" ? (citation ? "formula_image" : "paragraph") : block.type,
        ...(citation
          ? { source: { ...citation, anchor, prefix: "", suffix: "" } }
          : {}),
      };
    }));
  const groups = formulaGroups(ordered, regions);
  return (
    <div className="answer-content">
      {ordered.map((block, blockIndex) => {
        if (block.type === 'comparison_table') return <ComparisonTable key={block.id} block={block} />;
        const term = "(?:[A-Za-z]+|[0-9]+(?:[.,][0-9]+)?)";
        const expression = term + "(?:\\s*[.·×*+\\-]\\s*" + term + ")*";
        const simple =
          block.text &&
          new RegExp("^" + expression + "\\s*=\\s*" + expression + "$").test(
            block.text,
          ) &&
          !/[Δδ^_²³⁰-⁹₀-₉\uFFFD\uE000-\uF8FF]/.test(block.text) &&
          !/\b[A-Za-z]\s+\d|\b\d\s+[A-Za-z]/.test(block.text);
        const verified =
          block.source &&
          citations.some(
            (item) =>
              item.ma_doan_tai_lieu === block.source.ma_doan_tai_lieu &&
              item.ma_tai_lieu === block.source.ma_tai_lieu &&
              (item.noi_dung_ngu_canh || "")
                .replace(/\s/gu, "")
                .includes((block.text || "").replace(/\s/gu, "")),
          );
        if (
          block.type === "formula_text" ||
          (block.type === "formula_image" && block.mediaKind !== 'table' && simple && verified)
        )
          return (
            <div key={block.id} className="answer-formula answer-formula--text">
              {block.text}
            </div>
          );
        if (block.type === "formula_image") {
          if(block.imagePath) {
            const citation = storedMediaCitation(block, citations);
            if (!citation) return <p key={block.id} className="hint">Không xác minh được nguồn của ảnh này.</p>;
            const stored = <StoredFormulaImage block={block} onOpen={onCitation} citation={citation}/>;
            return block.mediaKind === 'table' && block.presentation !== 'primary'
              ? <SourceTable key={block.id} citation={citation} onOpen={onCitation}>{stored}</SourceTable>
              : <StoredFormulaImage key={block.id} block={block} onOpen={onCitation} citation={citation}/>;
          }
          const citation =
            block.source &&
            citations.find(
              (item) =>
                item.ma_tai_lieu === block.source.ma_tai_lieu &&
                item.ma_doan_tai_lieu === block.source.ma_doan_tai_lieu,
            );
          if (!citation) return <p key={block.id} className="hint">Không xác minh được vị trí công thức này trong nguồn.</p>;
          const region=regions[block.id];
          const group = groups[block.id];
          const duplicate=region && ordered.slice(0,blockIndex).some(previous=>{
            const other=regions[previous.id];
            return other && other.ma_tai_lieu===region.ma_tai_lieu && other.page===region.page
              && ['left','top','width','height'].every(key=>Math.abs(other[key]-region[key])<3);
          });
          const target = {
            ...citation,
            trang_bat_dau: block.source.trang_bat_dau,
            trang_ket_thuc: block.source.trang_ket_thuc,
          };
          const preview = (
            <Suspense
              key={block.id}
              fallback={<p role="status">{block.mediaKind === 'table' ? 'Đang tải bảng gốc…' : 'Đang tải vùng công thức tại đây…'}</p>}
            >
              <FormulaImage
                citation={target}
                block={block}
                cau_hoi={block.text}
                onOpen={onCitation}
                onRegion={onRegion}
                mergedRegion={group?.leader === block.id ? group.region : undefined}
                cropKey={group?.leader === block.id ? group.key : undefined}
                onCropReady={onCropReady}
                duplicate={!!duplicate || !!(group && group.leader !== block.id && readyCrops[group.key])}
              />
            </Suspense>
          );
          return block.mediaKind === 'table' && block.presentation !== 'primary'
            ? <SourceTable key={block.id} citation={target} onOpen={onCitation}>{preview}</SourceTable>
            : preview;
        }
        if (block.type === "list") {
          const List = block.ordered ? 'ol' : 'ul';
          return (
            <List key={block.id} start={block.ordered ? block.start : undefined}>
              {block.items.map((item, index) => (
                <li key={index}><AnswerListItem text={item} /></li>
              ))}
            </List>
          );
        }
        if (block.type === "heading" || block.heading)
          return <h4 key={block.id}><AnswerText text={block.text} /></h4>;
        return <p key={block.id}><AnswerText text={block.text} /></p>;
      })}
    </div>
  );
}
