/** Snapshot stored with each generated report card; renderers only read this. */
export interface ReportCardData {
  version: 1;
  generatedAt: string;
  school: {
    name: string;
    motto: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    logoKey: string | null;
    primaryColor: string;
    secondaryColor: string;
    headTitle: string;
    headName: string;
    termLabel: string;
  };
  student: {
    id: string;
    name: string;
    studentNo: string;
    gender: string;
    dateOfBirth: string | null;
    age: number | null;
    photoKey: string | null;
    custom: Record<string, string>;
  };
  className: string;
  classTeacher: string | null;
  term: { name: string; year: string; startsOn: string; endsOn: string; nextTermBegins: string | null };
  classSize: number;
  components: { id: string; name: string; shortName: string; weight: number; category: string }[];
  subjects: {
    id: string;
    name: string;
    code: string;
    components: Record<string, number | null>;
    categories: Record<string, number | null>;
    total: number | null;
    grade: string | null;
    point: number | null;
    remark: string | null;
    position: number | null;
    classAverage: number | null;
    highest: number | null;
    lowest: number | null;
    teacher: string | null;
  }[];
  summary: {
    totalScore: number | null;
    average: number | null;
    aggregate: number | null;
    position: number | null;
    classAverage: number | null;
    subjectsGraded: number;
    subjectsPassed: number;
    showPosition: boolean;
  };
  attendance: { present: number; total: number; absent: number; rate: number | null; byCode: Record<string, number>; labels: Record<string, string> };
  ratings: Record<string, string>;
  activities: { name: string; role: string | null; achievements: string | null }[];
  remarks: { classTeacher: string | null; head: string | null };
  promotion: { label: string; toClass: string | null } | null;
  gradingKey: { grade: string; min: number; max: number; description: string | null }[];
}
