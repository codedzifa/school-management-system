import "server-only";
/**
 * PDF renderer for report cards (individual and bulk class downloads).
 * Uses the same model functions as the HTML renderer so content matches.
 * Built-in Helvetica keeps files small (no font downloads).
 */
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { ReportCardData } from "@/lib/report/data";
import { attendanceLine, fmtLongDate, infoFields, subjectTable, summaryItems, themeColor } from "@/lib/report/model";
import type { ReportLayout, ReportSection } from "@/lib/report/template";
import { readFileByKey } from "./storage";

type Img = { data: Buffer; format: "png" | "jpg" } | null;

async function loadImage(key: string | null): Promise<Img> {
  if (!key) return null;
  const f = await readFileByKey(key);
  if (!f) return null;
  if (f.mime === "image/png") return { data: f.data, format: "png" };
  if (f.mime === "image/jpeg") return { data: f.data, format: "jpg" };
  return null; // WebP is not supported by the PDF engine; the placeholder is shown instead.
}

const base = StyleSheet.create({
  page: { padding: 24, fontFamily: "Helvetica", color: "#0f172a" },
  row: { flexDirection: "row" },
  bold: { fontFamily: "Helvetica-Bold" },
});

function Heading({ children, color }: { children: ReactNode; color: string }) {
  return <Text style={{ backgroundColor: color, color: "white", fontFamily: "Helvetica-Bold", paddingVertical: 2, paddingHorizontal: 5, marginTop: 6, textTransform: "uppercase" }}>{children}</Text>;
}

function colFlex(key: string) {
  if (key === "subject") return 3;
  if (key === "remark" || key === "teacher") return 2.4;
  return 1;
}

function Section({ s, data, layout, color, logo, photo }: { s: ReportSection; data: ReportCardData; layout: ReportLayout; color: string; logo: Img; photo: Img }) {
  const bw = 0.75;
  const cell = { borderWidth: bw, borderColor: layout.theme.bordered ? color : "#cbd5e1", paddingVertical: 2, paddingHorizontal: 3 };
  switch (s.type) {
    case "header": {
      const contacts = s.showContacts ? [data.school.address, data.school.phone, data.school.email].filter(Boolean).join("  ·  ") : "";
      const banner = layout.theme.headerStyle === "banner";
      return (
        <View>
          <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: banner ? color : undefined, padding: 6, borderBottomWidth: banner ? 0 : 2, borderBottomColor: color }}>
            {s.showLogo && logo && (
              <View style={{ backgroundColor: "white", padding: 2, borderRadius: 4, marginRight: 8 }}>
                <Image src={logo} style={{ width: 48, height: 48, objectFit: "contain" }} />
              </View>
            )}
            <View style={{ flex: 1, alignItems: banner && logo ? "flex-start" : "center" }}>
              <Text style={{ fontFamily: "Helvetica-Bold", fontSize: layout.theme.fontSize * 1.9, color: banner ? "white" : color }}>{data.school.name.toUpperCase()}</Text>
              {s.showMotto && data.school.motto && <Text style={{ fontFamily: "Helvetica-Oblique", color: banner ? "white" : "#0f172a" }}>{data.school.motto}</Text>}
              {contacts ? <Text style={{ fontSize: layout.theme.fontSize * 0.85, color: banner ? "white" : "#475569" }}>{contacts}</Text> : null}
            </View>
          </View>
          <Text style={{ textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: layout.theme.fontSize * 1.25, marginTop: 4, color, letterSpacing: 1 }}>{layout.title.toUpperCase()}</Text>
        </View>
      );
    }
    case "student_info": {
      const f = infoFields(data, s.fields);
      const rows = Array.from({ length: Math.ceil(f.length / 2) }, (_, r) => f.slice(r * 2, r * 2 + 2));
      return (
        <View style={{ flexDirection: "row", marginTop: 6 }}>
          <View style={{ flex: 1 }}>
            {rows.map((r, i) => (
              <View key={i} style={base.row}>
                {r.map(([k, v]) => (
                  <View key={k} style={{ flexDirection: "row", flex: 1 }}>
                    <Text style={{ ...cell, ...base.bold, width: "36%", backgroundColor: "#f8fafc" }}>{k}</Text>
                    <Text style={{ ...cell, flex: 1 }}>{v}</Text>
                  </View>
                ))}
                {r.length === 1 && <View style={{ flex: 1 }} />}
              </View>
            ))}
          </View>
          {s.showPhoto && (
            <View style={{ width: 62, height: 74, marginLeft: 6, borderWidth: bw, borderColor: color, alignItems: "center", justifyContent: "center" }}>
              {photo ? <Image src={photo} style={{ width: 62, height: 74, objectFit: "cover" }} /> : <Text style={{ color: "#94a3b8" }}>Photo</Text>}
            </View>
          )}
        </View>
      );
    }
    case "subjects_table": {
      const t = subjectTable(data, s.columns);
      const left = (k: string) => k === "subject" || k === "remark" || k === "teacher";
      return (
        <View style={{ marginTop: 6 }}>
          <View style={{ ...base.row, backgroundColor: "#eef2f7" }}>
            {t.cols.map((c) => (
              <Text key={c.key} style={{ ...cell, ...base.bold, flex: colFlex(c.key), textAlign: left(c.key) ? "left" : "center" }}>
                {c.label}
              </Text>
            ))}
          </View>
          {t.rows.map((r, i) => (
            <View key={i} style={base.row} wrap={false}>
              {r.map((v, j) => (
                <Text key={j} style={{ ...cell, flex: colFlex(t.cols[j].key), textAlign: left(t.cols[j].key) ? "left" : "center", fontFamily: t.cols[j].key === "total" || t.cols[j].key === "grade" ? "Helvetica-Bold" : "Helvetica" }}>
                  {v}
                </Text>
              ))}
            </View>
          ))}
        </View>
      );
    }
    case "summary": {
      const items = summaryItems(data, s.items);
      return (
        <View style={{ ...base.row, marginTop: 6 }}>
          {items.map(([k, v], i) => (
            <View key={k} style={{ ...cell, flex: 1, alignItems: "center", marginLeft: i ? 4 : 0 }}>
              <Text style={{ fontSize: layout.theme.fontSize * 0.8, color: "#475569" }}>{k.toUpperCase()}</Text>
              <Text style={{ ...base.bold, fontSize: layout.theme.fontSize * 1.3 }}>{v}</Text>
            </View>
          ))}
        </View>
      );
    }
    case "attendance":
      return (
        <View wrap={false}>
          <Heading color={color}>Attendance</Heading>
          <Text style={{ paddingVertical: 2 }}>
            {attendanceLine(data)}
            {data.attendance.total > 0 ? `  ·  ${Object.entries(data.attendance.byCode).map(([c, n]) => `${data.attendance.labels[c] ?? c}: ${n}`).join(", ")}` : ""}
          </Text>
        </View>
      );
    case "ratings": {
      const rows = Array.from({ length: Math.ceil(s.traits.length / 2) }, (_, r) => s.traits.slice(r * 2, r * 2 + 2));
      return (
        <View wrap={false}>
          <Heading color={color}>{s.title}</Heading>
          {rows.map((r, i) => (
            <View key={i} style={base.row}>
              {r.map((t) => (
                <View key={t.key} style={{ flexDirection: "row", flex: 1 }}>
                  <Text style={{ ...cell, ...base.bold, width: "40%", backgroundColor: "#f8fafc" }}>{t.label}</Text>
                  <Text style={{ ...cell, flex: 1 }}>{data.ratings[t.key] ?? "–"}</Text>
                </View>
              ))}
              {r.length === 1 && <View style={{ flex: 1 }} />}
            </View>
          ))}
        </View>
      );
    }
    case "activities":
      return (
        <View wrap={false}>
          <Heading color={color}>Clubs & activities</Heading>
          <Text style={{ paddingVertical: 2 }}>{data.activities.length ? data.activities.map((a) => `${a.name} (${a.role ?? "Member"})${a.achievements ? ` – ${a.achievements}` : ""}`).join("; ") : "None recorded."}</Text>
        </View>
      );
    case "remarks":
      return (
        <View wrap={false}>
          <Heading color={color}>Remarks</Heading>
          {s.items.includes("class_teacher") && (
            <View style={base.row}>
              <Text style={{ ...cell, ...base.bold, width: "30%" }}>Class teacher{data.classTeacher ? ` (${data.classTeacher})` : ""}</Text>
              <Text style={{ ...cell, flex: 1 }}>{data.remarks.classTeacher ?? ""}</Text>
            </View>
          )}
          {s.items.includes("head") && (
            <View style={base.row}>
              <Text style={{ ...cell, ...base.bold, width: "30%" }}>
                {data.school.headTitle}
                {data.school.headName ? ` (${data.school.headName})` : ""}
              </Text>
              <Text style={{ ...cell, flex: 1 }}>{data.remarks.head ?? ""}</Text>
            </View>
          )}
        </View>
      );
    case "promotion":
      return data.promotion ? (
        <Text style={{ ...base.bold, marginTop: 6 }}>
          Promotion status: <Text style={{ color }}>{data.promotion.label}</Text>
          {data.promotion.toClass ? ` to ${data.promotion.toClass}` : ""}
        </Text>
      ) : null;
    case "next_term":
      return (
        <Text style={{ marginTop: 3 }}>
          <Text style={base.bold}>Next term begins: </Text>
          {fmtLongDate(data.term.nextTermBegins)}
        </Text>
      );
    case "grading_key":
      return (
        <Text style={{ marginTop: 4, fontSize: layout.theme.fontSize * 0.8, color: "#475569" }}>
          <Text style={base.bold}>Grading key: </Text>
          {data.gradingKey.map((g) => `${g.grade} = ${g.min}–${g.max}${g.description ? ` (${g.description})` : ""}`).join("; ")}
        </Text>
      );
    case "text":
      return <Text style={{ marginTop: 4 }}>{s.text}</Text>;
    case "signatures":
      return (
        <View style={{ ...base.row, marginTop: 24 }} wrap={false}>
          {s.items.map((x, i) => (
            <View key={x} style={{ flex: 1, borderTopWidth: 0.75, borderTopColor: "#0f172a", marginLeft: i ? 16 : 0, alignItems: "center", paddingTop: 2 }}>
              <Text style={{ fontSize: layout.theme.fontSize * 0.85 }}>{x}</Text>
            </View>
          ))}
        </View>
      );
  }
}

export async function renderReportsPdf(reports: { data: ReportCardData; layout: ReportLayout }[], title: string): Promise<Buffer> {
  const logoCache = new Map<string, Img>();
  const pages = [];
  for (const r of reports) {
    const lk = r.data.school.logoKey ?? "";
    if (!logoCache.has(lk)) logoCache.set(lk, await loadImage(r.data.school.logoKey));
    pages.push({ ...r, logo: logoCache.get(lk) ?? null, photo: await loadImage(r.data.student.photoKey) });
  }
  const doc = (
    <Document title={title} author="Skuul" creator="Skuul School Management">
      {pages.map((p, i) => {
        const color = themeColor(p.layout, p.data);
        return (
          <Page key={i} size={p.layout.page.size} orientation={p.layout.page.orientation} style={{ ...base.page, fontSize: p.layout.theme.fontSize }}>
            <View style={{ borderWidth: p.layout.theme.bordered ? 1.5 : 0, borderColor: color, padding: p.layout.theme.bordered ? 8 : 0, flexGrow: 1 }}>
              {p.layout.sections.map((s, j) => (
                <Section key={j} s={s} data={p.data} layout={p.layout} color={color} logo={p.logo} photo={p.photo} />
              ))}
            </View>
            <Text style={{ position: "absolute", bottom: 10, left: 24, right: 24, fontSize: 6.5, color: "#94a3b8", textAlign: "center" }} fixed>
              {p.data.student.name} · {p.data.student.studentNo} · Generated {new Date(p.data.generatedAt).toLocaleDateString("en-GB")}
            </Text>
          </Page>
        );
      })}
    </Document>
  );
  return renderToBuffer(doc);
}
