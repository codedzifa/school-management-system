/**
 * HTML report card renderer (preview, browser printing, parent portal).
 * Pure presentational: takes a stored snapshot + layout. Sized for A4/Letter
 * so that "Print" from the browser matches the PDF closely.
 */
import type { CSSProperties } from "react";
import type { ReportCardData } from "@/lib/report/data";
import { attendanceLine, fmtLongDate, infoFields, subjectTable, summaryItems, themeColor } from "@/lib/report/model";
import type { ReportLayout, ReportSection } from "@/lib/report/template";

export function ReportCard({ data, layout, logoUrl, photoUrl }: { data: ReportCardData; layout: ReportLayout; logoUrl?: string | null; photoUrl?: string | null }) {
  const color = themeColor(layout, data);
  const fs = layout.theme.fontSize;
  const border = layout.theme.bordered ? `1px solid ${color}` : "1px solid #e2e8f0";
  const landscape = layout.page.orientation === "landscape";
  const width = layout.page.size === "A4" ? (landscape ? "297mm" : "210mm") : landscape ? "279mm" : "216mm";
  const style: CSSProperties = { width, maxWidth: "100%", fontSize: `${fs}pt`, color: "#0f172a", ["--rc" as string]: color };
  return (
    <article className="report-card mx-auto bg-white shadow-sm print:shadow-none" style={{ ...style, padding: "10mm", border: layout.theme.bordered ? `2px solid ${color}` : undefined, boxSizing: "border-box", breakAfter: "page" }}>
      {layout.sections.map((s, i) => (
        <Section key={i} s={s} data={data} layout={layout} color={color} border={border} logoUrl={logoUrl} photoUrl={photoUrl} />
      ))}
    </article>
  );
}

function Heading({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <div style={{ background: color, color: "white", fontWeight: 700, padding: "2px 6px", fontSize: "0.95em", letterSpacing: "0.04em", textTransform: "uppercase", marginTop: 8 }}>{children}</div>
  );
}

function Section({ s, data, layout, color, border, logoUrl, photoUrl }: { s: ReportSection; data: ReportCardData; layout: ReportLayout; color: string; border: string; logoUrl?: string | null; photoUrl?: string | null }) {
  const cell: CSSProperties = { border, padding: "3px 5px" };
  switch (s.type) {
    case "header": {
      const contacts = s.showContacts ? [data.school.address, data.school.phone, data.school.email].filter(Boolean).join(" · ") : "";
      const logo = s.showLogo && logoUrl ? <img src={logoUrl} alt="" style={{ height: 64, width: 64, objectFit: "contain" }} /> : null;
      if (layout.theme.headerStyle === "banner") {
        return (
          <header>
            <div style={{ display: "flex", alignItems: "center", gap: 12, background: color, color: "white", padding: "8px 12px" }}>
              {logo && <div style={{ background: "white", borderRadius: 6, padding: 2 }}>{logo}</div>}
              <div style={{ flex: 1, textAlign: logo ? "left" : "center" }}>
                <div style={{ fontSize: "1.9em", fontWeight: 800, lineHeight: 1.1 }}>{data.school.name.toUpperCase()}</div>
                {s.showMotto && data.school.motto && <div style={{ fontStyle: "italic", opacity: 0.9 }}>{data.school.motto}</div>}
                {contacts && <div style={{ fontSize: "0.85em", opacity: 0.9 }}>{contacts}</div>}
              </div>
            </div>
            <div style={{ textAlign: "center", fontWeight: 800, fontSize: "1.25em", letterSpacing: "0.08em", marginTop: 6, color }}>{layout.title.toUpperCase()}</div>
          </header>
        );
      }
      return (
        <header style={{ textAlign: "center", borderBottom: layout.theme.headerStyle === "classic" ? `3px double ${color}` : `2px solid ${color}`, paddingBottom: 6 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, flexDirection: layout.theme.headerStyle === "centered" ? "column" : "row" }}>
            {logo}
            <div>
              <div style={{ fontSize: "1.9em", fontWeight: 800, color, lineHeight: 1.1 }}>{data.school.name.toUpperCase()}</div>
              {s.showMotto && data.school.motto && <div style={{ fontStyle: "italic" }}>{data.school.motto}</div>}
              {contacts && <div style={{ fontSize: "0.85em", color: "#475569" }}>{contacts}</div>}
            </div>
          </div>
          <div style={{ fontWeight: 800, fontSize: "1.25em", letterSpacing: "0.08em", marginTop: 6 }}>{layout.title.toUpperCase()}</div>
        </header>
      );
    }
    case "student_info": {
      const fields = infoFields(data, s.fields);
      return (
        <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
          <table style={{ flex: 1, borderCollapse: "collapse" }}>
            <tbody>
              {Array.from({ length: Math.ceil(fields.length / 2) }, (_, r) => (
                <tr key={r}>
                  {fields.slice(r * 2, r * 2 + 2).map(([k, v]) => (
                    <FieldCells key={k} k={k} v={v} cell={cell} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {s.showPhoto && (
            <div style={{ width: 80, height: 96, border, display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8", fontSize: "0.8em", overflow: "hidden" }}>
              {photoUrl ? <img src={photoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : "Photo"}
            </div>
          )}
        </div>
      );
    }
    case "subjects_table": {
      const t = subjectTable(data, s.columns);
      return (
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
          <thead>
            <tr style={{ background: `color-mix(in srgb, ${color} 12%, white)` }}>
              {t.cols.map((c) => (
                <th key={c.key} style={{ ...cell, textAlign: c.key === "subject" || c.key === "remark" || c.key === "teacher" ? "left" : "center", fontWeight: 700 }}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r, i) => (
              <tr key={i}>
                {r.map((v, j) => {
                  const k = t.cols[j].key;
                  return (
                    <td key={j} style={{ ...cell, textAlign: k === "subject" || k === "remark" || k === "teacher" ? "left" : "center", fontWeight: k === "total" || k === "grade" ? 700 : 400 }}>
                      {v}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    case "summary": {
      const items = summaryItems(data, s.items);
      return (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, items.length)}, 1fr)`, gap: 6, marginTop: 8 }}>
          {items.map(([k, v]) => (
            <div key={k} style={{ border, padding: "4px 6px", textAlign: "center" }}>
              <div style={{ fontSize: "0.8em", color: "#475569", textTransform: "uppercase" }}>{k}</div>
              <div style={{ fontWeight: 800, fontSize: "1.3em" }}>{v}</div>
            </div>
          ))}
        </div>
      );
    }
    case "attendance":
      return (
        <div>
          <Heading color={color}>Attendance</Heading>
          <div style={{ padding: "3px 2px" }}>
            {attendanceLine(data)}
            {data.attendance.total > 0 && (
              <span style={{ color: "#475569" }}>
                {" "}
                ·{" "}
                {Object.entries(data.attendance.byCode)
                  .map(([c, n]) => `${data.attendance.labels[c] ?? c}: ${n}`)
                  .join(", ")}
              </span>
            )}
          </div>
        </div>
      );
    case "ratings":
      return (
        <div>
          <Heading color={color}>{s.title}</Heading>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {Array.from({ length: Math.ceil(s.traits.length / 2) }, (_, r) => (
                <tr key={r}>
                  {s.traits.slice(r * 2, r * 2 + 2).map((t) => (
                    <FieldCells key={t.key} k={t.label} v={data.ratings[t.key] ?? "–"} cell={cell} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {s.scale.length > 0 && <div style={{ fontSize: "0.8em", color: "#64748b" }}>Scale: {s.scale.join(" · ")}</div>}
        </div>
      );
    case "activities":
      return (
        <div>
          <Heading color={color}>Clubs & activities</Heading>
          <div style={{ padding: "3px 2px" }}>{data.activities.length ? data.activities.map((a) => `${a.name} (${a.role ?? "Member"})${a.achievements ? ` – ${a.achievements}` : ""}`).join("; ") : "None recorded."}</div>
        </div>
      );
    case "remarks":
      return (
        <div>
          <Heading color={color}>Remarks</Heading>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {s.items.includes("class_teacher") && (
                <tr>
                  <td style={{ ...cell, width: "28%", fontWeight: 700 }}>Class teacher{data.classTeacher ? ` (${data.classTeacher})` : ""}</td>
                  <td style={cell}>{data.remarks.classTeacher ?? ""}</td>
                </tr>
              )}
              {s.items.includes("head") && (
                <tr>
                  <td style={{ ...cell, width: "28%", fontWeight: 700 }}>
                    {data.school.headTitle}
                    {data.school.headName ? ` (${data.school.headName})` : ""}
                  </td>
                  <td style={cell}>{data.remarks.head ?? ""}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      );
    case "promotion":
      return data.promotion ? (
        <div style={{ marginTop: 8, fontWeight: 700 }}>
          Promotion status: <span style={{ color }}>{data.promotion.label}</span>
          {data.promotion.toClass && ` to ${data.promotion.toClass}`}
        </div>
      ) : null;
    case "next_term":
      return (
        <div style={{ marginTop: 4 }}>
          <b>Next term begins:</b> {fmtLongDate(data.term.nextTermBegins)}
        </div>
      );
    case "grading_key":
      return (
        <div style={{ marginTop: 6, fontSize: "0.8em", color: "#475569" }}>
          <b>Grading key:</b> {data.gradingKey.map((g) => `${g.grade} = ${g.min}–${g.max}${g.description ? ` (${g.description})` : ""}`).join("; ")}
        </div>
      );
    case "text":
      return <p style={{ marginTop: 6, whiteSpace: "pre-wrap" }}>{s.text}</p>;
    case "signatures":
      return (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${s.items.length}, 1fr)`, gap: 20, marginTop: 28 }}>
          {s.items.map((x) => (
            <div key={x} style={{ borderTop: "1px solid #0f172a", textAlign: "center", paddingTop: 2, fontSize: "0.85em" }}>
              {x}
            </div>
          ))}
        </div>
      );
  }
}

function FieldCells({ k, v, cell }: { k: string; v: string; cell: CSSProperties }) {
  return (
    <>
      <td style={{ ...cell, fontWeight: 700, width: "18%", background: "#f8fafc" }}>{k}</td>
      <td style={{ ...cell, width: "32%" }}>{v}</td>
    </>
  );
}
