import { Document, Font, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import plusJakartaSemiBold from '../assets/fonts/PlusJakartaSans-SemiBold.ttf';
import plusJakartaBold from '../assets/fonts/PlusJakartaSans-Bold.ttf';
import interRegular from '../assets/fonts/Inter-Regular.ttf';
import interMedium from '../assets/fonts/Inter-Medium.ttf';
import interSemiBold from '../assets/fonts/Inter-SemiBold.ttf';
import { DISPLAY_DASH, formatMark } from '../engine';
import { strings } from '../strings/en';
import { designTokens } from '../theme/designTokens.g';
import type { ReportCardDoc } from '../types/models';

let fontsRegistered = false;

function ensurePdfFontsRegistered(): void {
  if (fontsRegistered) return;
  Font.register({
    family: designTokens.typography.fontFamily.heading,
    fonts: [
      { src: plusJakartaSemiBold, fontWeight: 600 },
      { src: plusJakartaBold, fontWeight: 700 },
    ],
  });
  Font.register({
    family: designTokens.typography.fontFamily.body,
    fonts: [
      { src: interRegular, fontWeight: 400 },
      { src: interMedium, fontWeight: 500 },
      { src: interSemiBold, fontWeight: 600 },
    ],
  });
  fontsRegistered = true;
}

const c = designTokens.color.light;
const s = designTokens.spacing;
const r = designTokens.radius;

const styles = StyleSheet.create({
  page: {
    backgroundColor: c.surface,
    color: c.text,
    fontFamily: designTokens.typography.fontFamily.body,
    fontSize: 10,
    paddingTop: s.xl,
    paddingBottom: s.xl,
    paddingHorizontal: s.xl,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  header: {
    marginBottom: s.md,
  },
  schoolName: {
    fontFamily: designTokens.typography.fontFamily.heading,
    fontSize: 15,
    fontWeight: 700,
    color: c.text,
    textTransform: 'uppercase',
    marginBottom: s.xs,
  },
  reportTitle: {
    fontFamily: designTokens.typography.fontFamily.heading,
    fontSize: 18,
    fontWeight: 700,
    color: c.primary,
    marginTop: s.xs,
  },
  studentBox: {
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: r.control,
    padding: s.md,
    marginBottom: s.md,
  },
  studentName: {
    fontFamily: designTokens.typography.fontFamily.heading,
    fontSize: 13,
    fontWeight: 700,
    color: c.text,
    marginBottom: s.xs,
  },
  metaLine: {
    fontSize: 10,
    color: c.textMuted,
    marginBottom: 2,
  },
  table: {
    width: '100%',
    marginBottom: s.md,
  },
  tableHeader: {
    flexDirection: 'row',
    borderBottomWidth: 1.5,
    borderBottomColor: c.primary,
    paddingBottom: s.sm,
    marginBottom: s.xs,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    paddingVertical: s.sm,
  },
  colSubject: {
    width: '36%',
    fontWeight: 500,
  },
  colMark: {
    width: '16%',
    textAlign: 'right',
  },
  colCoef: {
    width: '12%',
    textAlign: 'right',
  },
  colWeighted: {
    width: '16%',
    textAlign: 'right',
  },
  colRemark: {
    width: '20%',
    paddingLeft: s.sm,
  },
  headerCell: {
    fontWeight: 600,
    color: c.textMuted,
    fontSize: 9,
  },
  summaryBox: {
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: r.control,
    padding: s.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: s.md,
  },
  summaryItem: {
    flexDirection: 'column',
  },
  summaryLabel: {
    fontSize: 9,
    color: c.textMuted,
    marginBottom: s.xs,
  },
  summaryValueLg: {
    fontFamily: designTokens.typography.fontFamily.heading,
    fontSize: 16,
    fontWeight: 700,
    color: c.text,
  },
  summaryValue: {
    fontFamily: designTokens.typography.fontFamily.heading,
    fontSize: 12,
    fontWeight: 600,
    color: c.text,
  },
  overallRemark: {
    fontFamily: designTokens.typography.fontFamily.heading,
    fontSize: 11,
    fontWeight: 600,
    color: c.text,
    marginBottom: s.sm,
  },
  commentRow: {
    fontSize: 10,
    color: c.text,
    marginBottom: s.xs,
    lineHeight: 1.4,
  },
  commentLabel: {
    fontWeight: 600,
  },
  signatures: {
    flexDirection: 'row',
    gap: s.xl,
    marginTop: s.xl,
    marginBottom: s.md,
  },
  sigBlock: {
    width: '35%',
  },
  sigLine: {
    borderBottomWidth: 1,
    borderBottomColor: c.text,
    marginBottom: s.xs,
    height: s.lg,
  },
  sigLabel: {
    fontSize: 9,
    color: c.textMuted,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: c.border,
    paddingTop: s.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 9,
    color: c.textMuted,
  },
});

function formatPublishedDate(date: Date | null): string {
  if (!date) return '';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function ReportCardPdfDocument({ cards }: { readonly cards: readonly ReportCardDoc[] }) {
  ensurePdfFontsRegistered();

  return (
    <Document title={strings.reportCards.pdfTitle}>
      {cards.map((card) => {
        const snap = card.snapshot;
        const pubDate = formatPublishedDate(card.publishedAt);
        const versionLine =
          card.status === 'published' && pubDate
            ? `${strings.reportCards.versionPrefix} ${card.version} · ${strings.reportCards.publishedOnLabel} ${pubDate}`
            : `${strings.reportCards.versionPrefix} ${card.version} · ${strings.reportCards.statuses[card.status]}`;

        return (
          <Page key={card.id} size="A4" style={styles.page}>
            <View>
              <View style={styles.header}>
                <Text style={styles.schoolName}>{snap.schoolName}</Text>
                <Text style={styles.reportTitle}>{strings.reportCards.pdfTitle}</Text>
              </View>

              <View style={styles.studentBox}>
                <Text style={styles.studentName}>{snap.studentName}</Text>
                <Text style={styles.metaLine}>
                  {snap.className} · {snap.periodLabel}
                </Text>
                <Text style={styles.metaLine}>
                  {strings.reportCards.academicYearPrefix} {snap.academicYearLabel}
                  {snap.matricule ? ` · ${snap.matricule}` : ''}
                </Text>
              </View>

              <View style={styles.table}>
                <View style={styles.tableHeader}>
                  <Text style={[styles.colSubject, styles.headerCell]}>
                    {strings.reportCards.columns.subject}
                  </Text>
                  <Text style={[styles.colMark, styles.headerCell]}>
                    {strings.reportCards.columns.mark}
                  </Text>
                  <Text style={[styles.colCoef, styles.headerCell]}>
                    {strings.reportCards.columns.coefficient}
                  </Text>
                  <Text style={[styles.colWeighted, styles.headerCell]}>
                    {strings.reportCards.columns.weighted}
                  </Text>
                  <Text style={[styles.colRemark, styles.headerCell]}>
                    {strings.reportCards.columns.remark}
                  </Text>
                </View>

                {snap.subjects.map((sub) => (
                  <View key={sub.subjectId} style={styles.tableRow}>
                    <Text style={styles.colSubject}>{sub.subjectName}</Text>
                    <Text style={styles.colMark}>{formatMark(sub.mark)}</Text>
                    <Text style={styles.colCoef}>{sub.coefficient}</Text>
                    <Text style={styles.colWeighted}>{formatMark(sub.weighted)}</Text>
                    <Text style={styles.colRemark}>{sub.remark ?? DISPLAY_DASH}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.summaryBox}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>{strings.reportCards.columns.average}</Text>
                  <Text style={styles.summaryValueLg}>{formatMark(snap.average)}</Text>
                </View>

                {snap.showRank ? (
                  <View style={styles.summaryItem}>
                    <Text style={styles.summaryLabel}>{strings.reportCards.classRankLabel}</Text>
                    <Text style={styles.summaryValue}>
                      {snap.rank !== null
                        ? `${snap.rank} ${strings.reportCards.ofWord} ${snap.classSize}`
                        : DISPLAY_DASH}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>{strings.reportCards.classAverageLabel}</Text>
                  <Text style={styles.summaryValue}>{formatMark(snap.classAverage)}</Text>
                </View>
              </View>

              <Text style={styles.overallRemark}>
                {strings.reportCards.overallRemarkLabel}: {snap.remark ?? DISPLAY_DASH}
              </Text>

              {snap.teacherComment ? (
                <Text style={styles.commentRow}>
                  <Text style={styles.commentLabel}>
                    {strings.reportCards.teacherCommentLabel}:{' '}
                  </Text>
                  {snap.teacherComment}
                </Text>
              ) : null}

              {snap.principalComment ? (
                <Text style={styles.commentRow}>
                  <Text style={styles.commentLabel}>
                    {strings.reportCards.principalCommentLabel}:{' '}
                  </Text>
                  {snap.principalComment}
                </Text>
              ) : null}

              <View style={styles.signatures}>
                <View style={styles.sigBlock}>
                  <View style={styles.sigLine} />
                  <Text style={styles.sigLabel}>{strings.reportCards.classTeacherSignature}</Text>
                </View>
                <View style={styles.sigBlock}>
                  <View style={styles.sigLine} />
                  <Text style={styles.sigLabel}>{strings.reportCards.principalSignature}</Text>
                </View>
              </View>
            </View>

            <View style={styles.footer}>
              <Text>{versionLine}</Text>
              <Text>{strings.brand.name}</Text>
            </View>
          </Page>
        );
      })}
    </Document>
  );
}

export async function downloadReportCardsPdf(
  cards: readonly ReportCardDoc[],
  filename: string
): Promise<void> {
  if (cards.length === 0) return;
  const blob = await pdf(<ReportCardPdfDocument cards={cards} />).toBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
