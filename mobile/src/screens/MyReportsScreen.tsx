import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  BookmarkCheck,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  CloudOff,
  CloudUpload,
  Eye,
  FileClock,
  ImageIcon,
  ListChecks,
  MapPin,
  Route,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react-native';
import { modern, radii, typography } from '../constants/theme';
import { CitizenSession } from '../lib/citizenSession';
import { flushPendingEvidence } from '../lib/evidenceUpload';
import { CitizenReportItem, getCitizenReports, getReportImageUrl } from '../lib/reportsApi';
import { diffAndNotify } from '../lib/reportStatusTracker';
import { RoadTrackReplay } from '../components/RoadTrackReplay';

interface MyReportsScreenProps {
  navigation: { goBack: () => void; navigate: (screen: string) => void };
  session: CitizenSession;
}


const badgeColors: Record<'success' | 'destructive' | 'warning' | 'info' | 'secondary', { text: string; bg: string; border: string }> = {
  success: { text: '#16A34A', bg: '#DCFCE7', border: '#16A34A' },
  destructive: { text: '#DC2626', bg: '#FEE2E2', border: '#DC2626' },
  warning: { text: '#D97706', bg: '#FEF3C7', border: '#D97706' },
  info: { text: '#2563EB', bg: '#DBEAFE', border: '#2563EB' },
  secondary: { text: '#7C3AED', bg: '#EDE9FE', border: '#7C3AED' },
};

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MyReportsScreen({ navigation, session }: MyReportsScreenProps) {
  const [reports, setReports] = useState<CitizenReportItem[]>([]);
  const [serverAvailable, setServerAvailable] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isFlushingQueue, setIsFlushingQueue] = useState(false);
  /** Feature 6: which road-mode report card has the GPS replay expanded */
  const [expandedReplayId, setExpandedReplayId] = useState<string | null>(null);

  const loadReports = useCallback(async (refreshing = false) => {
    refreshing ? setIsRefreshing(true) : setIsLoading(true);
    try {
      // Proactively flush any offline queued evidence when loading/refreshing
      await flushPendingEvidence(session).catch(() => undefined);
    } catch {
      // ignore network flush error and continue loading reports
    }
    const result = await getCitizenReports(session);
    setReports(result.reports);
    setServerAvailable(result.serverAvailable);
    // Feature 1: check for status changes and alert the user
    void diffAndNotify(result.reports, session?.user?.id).catch(() => undefined);
    setIsLoading(false);
    setIsRefreshing(false);
  }, [session]);

  useFocusEffect(useCallback(() => {
    void loadReports();
  }, [loadReports]));

  const handleManualUpload = async () => {
    setIsFlushingQueue(true);
    try {
      await flushPendingEvidence(session);
    } finally {
      setIsFlushingQueue(false);
      void loadReports(true);
    }
  };

  const summary = useMemo(() => ({
    total: reports.length,
    open: reports.filter((report) => report.status === 'waiting' || report.status === 'pending').length,
    verified: reports.filter((report) => report.status === 'verified' || report.status === 'fixed').length,
  }), [reports]);

  // Feature 3: Filter tab state ('all' | 'verified' | 'duplicate' | 'queued')
  type FilterTab = 'all' | 'verified' | 'duplicate' | 'queued';
  const [filterTab, setFilterTab] = useState<FilterTab>('all');

  // Feature 4: Photo preview modal state
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; report: CitizenReportItem } | null>(null);

  const filterCounts = useMemo(() => {
    let verified = 0;
    let duplicate = 0;
    let queued = 0;
    for (const r of reports) {
      const isDup = r.is_duplicate !== undefined ? Boolean(r.is_duplicate) : r.deduplicationState === 'reused';
      if (r.status === 'waiting' || r.status === 'pending') {
        queued++;
      } else if (r.status === 'verified') {
        if (isDup) duplicate++;
        else verified++;
      }
    }
    return { all: reports.length, verified, duplicate, queued };
  }, [reports]);

  const filteredReports = useMemo(() => {
    if (filterTab === 'all') return reports;
    return reports.filter((r) => {
      const isDup = r.is_duplicate !== undefined ? Boolean(r.is_duplicate) : r.deduplicationState === 'reused';
      if (filterTab === 'queued') return r.status === 'waiting' || r.status === 'pending';
      if (filterTab === 'verified') return r.status === 'verified' && !isDup;
      if (filterTab === 'duplicate') return r.status === 'verified' && isDup;
      return true;
    });
  }, [reports, filterTab]);

  const renderReport = ({ item }: { item: CitizenReportItem }) => {
    // Contract:
    // const isDuplicate = report.deduplication_state === 'reused'; OR const isDuplicate = report.is_duplicate;
    // (Do not check canonical_issue_id or deduplication_state truthiness)
    const isDuplicate = item.is_duplicate !== undefined
      ? Boolean(item.is_duplicate)
      : item.deduplicationState === 'reused';

    const details = item.detectionDetails;
    const colors = isDuplicate
      ? badgeColors.info
      : (badgeColors[details.badgeColorType] || badgeColors.secondary);
    const isReplayExpanded = expandedReplayId === item.id;
    const canShowReplay = item.mode === 'road' && item.status === 'verified'
      && item.evidenceMetadata?.locationTrack
      && item.evidenceMetadata.locationTrack.length >= 2;
    const imageUrl = item.mediaUri || (item.image_s3_key ? getReportImageUrl(item.image_s3_key) : null);

    const renderStatusIcon = () => {
      if (isDuplicate || details.statusLabel.toLowerCase().includes('already') || details.badgeColorType === 'info') {
        return <BookmarkCheck size={14} color={colors.text} />;
      }
      if (details.badgeColorType === 'success') {
        return <CheckCircle2 size={14} color={colors.text} />;
      }
      if (details.badgeColorType === 'destructive') {
        return <XCircle size={14} color={colors.text} />;
      }
      if (details.badgeColorType === 'warning') {
        return <Sparkles size={14} color={colors.text} />;
      }
      if (details.badgeColorType === 'secondary') {
        return <CloudUpload size={14} color={colors.text} />;
      }
      return <CheckCircle2 size={14} color={colors.text} />;
    };

    return (
      <View style={styles.reportCard}>
        <View style={styles.reportHeaderRow}>
          <View style={styles.reportTypeBadge}>
            {item.mode === 'road' ? (
              <Route size={16} color={modern.primary} />
            ) : (
              <Camera size={16} color={modern.primary} />
            )}
            <Text style={styles.reportTypeText}>
              {item.mode === 'road' ? 'Road coverage' : 'Single pothole'}
            </Text>
          </View>
          <View
            style={[
              styles.statusBadge,
              { borderColor: colors.border, backgroundColor: colors.bg },
            ]}
          >
            {renderStatusIcon()}
            <Text style={[styles.statusText, { color: colors.text }]}>
              {isDuplicate && item.status === 'verified' ? 'Already detected' : details.statusLabel}
            </Text>
          </View>
        </View>

        <View style={styles.detectionBox}>
          <Text style={styles.detectionDescription}>
            {isDuplicate && item.status === 'verified'
              ? 'Pothole already on record · Tagged as duplicate verification'
              : details.descriptionText}
          </Text>
        </View>

        {item.status === 'waiting' && (
          <TouchableOpacity
            style={styles.retryUploadButton}
            onPress={handleManualUpload}
            disabled={isFlushingQueue}
          >
            {isFlushingQueue ? (
              <ActivityIndicator size="small" color={modern.primary} />
            ) : (
              <>
                <CloudUpload size={16} color={modern.primary} />
                <Text style={styles.retryUploadText}>Upload now</Text>
              </>
            )}
          </TouchableOpacity>
        )}

        {/* Feature 6: Road Track Replay toggle */}
        {canShowReplay && (
          <>
            <TouchableOpacity
              style={styles.replayToggle}
              onPress={() => setExpandedReplayId(isReplayExpanded ? null : item.id)}
            >
              {isReplayExpanded
                ? <ChevronUp size={15} color={modern.primary} />
                : <ChevronDown size={15} color={modern.primary} />}
              <Text style={styles.replayToggleText}>
                {isReplayExpanded ? 'Hide route replay' : 'Show route replay'}
              </Text>
            </TouchableOpacity>
            {isReplayExpanded && (
              <View style={styles.replayContainer}>
                <RoadTrackReplay locationTrack={item.evidenceMetadata!.locationTrack} />
              </View>
            )}
          </>
        )}

        {imageUrl && (
          <TouchableOpacity
            style={styles.viewPhotoButton}
            onPress={() => setPreviewPhoto({ url: imageUrl, report: item })}
          >
            <ImageIcon size={14} color={modern.primary} />
            <Text style={styles.viewPhotoText}>View photo</Text>
            <Eye size={14} color={modern.primary} />
          </TouchableOpacity>
        )}

        <View style={styles.reportMetaRow}>
          <Text style={styles.reportDate}>{formatDate(item.createdAt)}</Text>
          <View style={styles.coordinateRow}>
            <MapPin size={13} color={modern.textSecondary} />
            <Text style={styles.coordinates}>
              {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}
            </Text>
          </View>
        </View>
      </View>
    );
  };


  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityLabel="Back to map" style={styles.headerButton} onPress={navigation.goBack}>
          <View style={styles.backCircle}>
            <ArrowLeft size={20} color="#FFFFFF" />
          </View>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My reports</Text>
        <View style={styles.headerButton} />
      </View>

      <View style={styles.summary}>
        <View style={styles.summaryItem}><ListChecks size={22} color={modern.primary} /><Text style={styles.summaryValue}>{summary.total}</Text><Text style={styles.summaryLabel}>Total</Text></View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}><Clock3 size={21} color={modern.textSecondary} /><Text style={styles.summaryValue}>{summary.open}</Text><Text style={styles.summaryLabel}>Pending / Queued</Text></View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}><CheckCircle2 size={21} color={modern.success} /><Text style={styles.summaryValue}>{summary.verified}</Text><Text style={styles.summaryLabel}>Accepted / Fixed</Text></View>
      </View>

      {!serverAvailable && (
        <View style={styles.serverNotice}>
          <CloudOff size={18} color={modern.warning} />
          <Text style={styles.serverNoticeText}>Showing reports saved on this phone</Text>
        </View>
      )}

      {/* Feature 3: Horizontal Filter Tabs */}
      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          <TouchableOpacity
            style={[styles.filterPill, filterTab === 'all' && styles.filterPillActive]}
            onPress={() => setFilterTab('all')}
          >
            <Text style={[styles.filterPillText, filterTab === 'all' && styles.filterPillTextActive]}>
              All ({filterCounts.all})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterPill, filterTab === 'verified' && styles.filterPillActive]}
            onPress={() => setFilterTab('verified')}
          >
            <Text style={[styles.filterPillText, filterTab === 'verified' && styles.filterPillTextActive]}>
              Verified ({filterCounts.verified})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterPill, filterTab === 'duplicate' && styles.filterPillActive]}
            onPress={() => setFilterTab('duplicate')}
          >
            <Text style={[styles.filterPillText, filterTab === 'duplicate' && styles.filterPillTextActive]}>
              Duplicates ({filterCounts.duplicate})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterPill, filterTab === 'queued' && styles.filterPillActive]}
            onPress={() => setFilterTab('queued')}
          >
            <Text style={[styles.filterPillText, filterTab === 'queued' && styles.filterPillTextActive]}>
              Queued ({filterCounts.queued})
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {isLoading ? (
        <View style={styles.loading}><ActivityIndicator size="large" color={modern.primary} /></View>
      ) : (
        <FlatList
          data={filteredReports}
          keyExtractor={(item) => `${item.source}-${item.id}`}
          renderItem={renderReport}
          contentContainerStyle={[styles.list, filteredReports.length === 0 && styles.emptyList]}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void loadReports(true)} tintColor={modern.primary} colors={[modern.primary]} />}
          ListEmptyComponent={(
            <View style={styles.empty}>
              <FileClock size={54} color={modern.textSecondary} />
              <Text style={styles.emptyTitle}>No reports in this tab</Text>
              <Text style={styles.emptyText}>
                {filterTab === 'all'
                  ? 'Your submitted roads and potholes with AI detection info will appear here.'
                  : `No ${filterTab} reports found.`}
              </Text>
            </View>
          )}
        />
      )}

      <View style={styles.bottomNavigation}>
        <TouchableOpacity style={styles.reportButton} onPress={() => navigation.navigate('ReportingMode')}>
          <Camera size={20} color="#FFFFFF" />
          <Text style={styles.reportButtonText}>Report</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navStatsButton} onPress={() => navigation.navigate('Stats')}>
          <BarChart3 size={20} color={modern.textPrimary} />
          <Text style={styles.navStatsText}>Stats</Text>
        </TouchableOpacity>
        <View style={styles.activeReportsButton}>
          <ListChecks size={20} color={modern.primary} />
          <Text style={styles.activeReportsText}>My reports</Text>
        </View>
      </View>

      {/* Feature 4: Full-Screen Photo Zoom & Preview Modal */}
      <Modal
        visible={!!previewPhoto}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewPhoto(null)}
      >
        <View style={styles.modalBackdrop}>
          <SafeAreaView style={styles.modalSafeArea}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderTitle}>
                <Camera size={16} color="#FFFFFF" />
                <Text style={styles.modalTitle}>Captured Evidence</Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={() => setPreviewPhoto(null)}
              >
                <X size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <View style={styles.modalImageContainer}>
              {previewPhoto?.url && (
                <Image
                  source={{ uri: previewPhoto.url }}
                  style={styles.modalImage}
                  resizeMode="contain"
                />
              )}
            </View>

            {previewPhoto?.report && (
              <View style={styles.modalFooter}>
                <View style={styles.modalMetaRow}>
                  <Text style={styles.modalDate}>
                    {formatDate(previewPhoto.report.createdAt)}
                  </Text>
                  <Text style={styles.modalCoords}>
                    {previewPhoto.report.latitude.toFixed(5)}, {previewPhoto.report.longitude.toFixed(5)}
                  </Text>
                </View>
                <Text style={styles.modalDesc}>
                  {previewPhoto.report.detectionDetails.descriptionText}
                </Text>
              </View>
            )}
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: modern.background },
  header: { height: 64, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: modern.border, backgroundColor: modern.surface },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  backCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: modern.primary, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xl, color: modern.heading },
  summary: { minHeight: 88, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', backgroundColor: modern.surface, borderBottomWidth: 1, borderColor: modern.border },
  summaryItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  summaryValue: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xl, color: modern.heading },
  summaryLabel: { fontFamily: typography.fontFamilyMedium, fontSize: 11, color: modern.textSecondary },
  summaryDivider: { width: 1, height: 40, backgroundColor: modern.border },
  serverNotice: { minHeight: 42, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: modern.warningBg },
  serverNoticeText: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.warning },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: 16, paddingBottom: 104, gap: 12 },
  emptyList: { flexGrow: 1, justifyContent: 'center' },
  reportCard: {
    padding: 14,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: modern.border,
    backgroundColor: modern.background,
    gap: 10,
    shadowColor: modern.shadow,
    shadowOpacity: 1,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 2,
  },
  reportHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  reportTypeBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reportTypeText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.heading },
  statusBadge: { minHeight: 28, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 5 },
  statusText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xs },
  detectionBox: { padding: 10, borderRadius: radii.md, backgroundColor: modern.surface, borderWidth: 1, borderColor: modern.border },
  detectionDescription: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.textPrimary, lineHeight: 18 },
  retryUploadButton: { height: 36, borderRadius: radii.md, borderWidth: 1, borderColor: modern.primary, backgroundColor: modern.mutedSurface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  retryUploadText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xs, color: modern.primary },
  replayToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radii.md, backgroundColor: modern.mutedSurface, alignSelf: 'flex-start' },
  replayToggleText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xs, color: modern.primary },
  replayContainer: { padding: 10, borderRadius: radii.md, backgroundColor: modern.surface, borderWidth: 1, borderColor: modern.border },
  reportMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 2 },
  reportDate: { fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.xs, color: modern.textSecondary },
  coordinateRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  coordinates: { fontFamily: typography.monoFamily, fontSize: 11, color: modern.textSecondary },
  empty: { alignItems: 'center', gap: 10, padding: 28 },
  emptyTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xl, color: modern.heading },
  emptyText: { maxWidth: 280, textAlign: 'center', fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.sm, color: modern.textSecondary },
  filterBar: { height: 48, backgroundColor: modern.surface, borderBottomWidth: 1, borderColor: modern.border },
  filterScroll: { paddingHorizontal: 16, alignItems: 'center', gap: 8 },
  filterPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.full, backgroundColor: modern.mutedSurface, borderWidth: 1, borderColor: modern.border },
  filterPillActive: { backgroundColor: modern.primary, borderColor: modern.primary },
  filterPillText: { fontFamily: typography.fontFamilyMedium, fontSize: 12, color: modern.textSecondary },
  filterPillTextActive: { fontFamily: typography.fontFamilyBold, color: '#FFFFFF' },
  viewPhotoButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radii.md, backgroundColor: modern.mutedSurface, alignSelf: 'flex-start' },
  viewPhotoText: { fontFamily: typography.fontFamilyBold, fontSize: 11, color: modern.primary },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' },
  modalSafeArea: { flex: 1, justifyContent: 'space-between' },
  modalHeader: { height: 56, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalHeaderTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  modalTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: '#FFFFFF' },
  modalCloseButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  modalImageContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
  modalImage: { width: '100%', height: '100%', borderRadius: radii.lg },
  modalFooter: { padding: 16, backgroundColor: 'rgba(0,0,0,0.7)', gap: 6 },
  modalMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalDate: { fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.xs, color: '#CCCCCC' },
  modalCoords: { fontFamily: typography.monoFamily, fontSize: 11, color: '#AAAAAA' },
  modalDesc: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: '#FFFFFF' },
  bottomNavigation: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 78, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: modern.surface, borderTopWidth: 1, borderColor: modern.border },
  reportButton: { flex: 1, height: 50, borderRadius: radii.lg, backgroundColor: modern.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  reportButtonText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: '#FFFFFF' },
  navStatsButton: { flex: 1, height: 50, borderRadius: radii.lg, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  navStatsText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.textPrimary },
  activeReportsButton: { flex: 1.1, height: 50, borderRadius: radii.lg, borderWidth: 1, borderColor: modern.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  activeReportsText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.primary },
});

