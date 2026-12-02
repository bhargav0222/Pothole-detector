import React, { useEffect, useState } from 'react';
import {
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BarChart3,
  Bell,
  Camera,
  CloudUpload,
  ListChecks,
  Map,
  MapPin,
  UserRound,
} from 'lucide-react-native';
import { modern, radii, typography } from '../constants/theme';
import { CitizenSession } from '../lib/citizenSession';
import { getPendingEvidenceCount } from '../lib/evidenceQueue';
import { flushPendingEvidence } from '../lib/evidenceUpload';

interface HomeScreenProps {
  navigation: { navigate: (screen: string, params?: any) => void };
  session: CitizenSession;
}

interface ActionCardProps {
  label: string;
  icon: React.ReactNode;
  bg: string;
  fg: string;
  onPress: () => void;
  badge?: number;
}

function ActionCard({ label, icon, bg, fg, onPress, badge }: ActionCardProps) {
  return (
    <TouchableOpacity style={[styles.card, { backgroundColor: bg }]} onPress={onPress} activeOpacity={0.78}>
      {badge != null && badge > 0 && (
        <View style={styles.cardBadge}><Text style={styles.cardBadgeText}>{badge}</Text></View>
      )}
      <View style={[styles.cardIconWrap, { backgroundColor: 'rgba(0,0,0,0.06)' }]}>
        {icon}
      </View>
      <Text style={[styles.cardLabel, { color: fg }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function getGreeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function firstName(session: CitizenSession): string {
  const name = session?.user?.name || session?.user?.phone || 'there';
  return name.split(' ')[0];
}

export function HomeScreen({ navigation, session }: HomeScreenProps) {
  const [pendingCount, setPendingCount] = useState(0);
  const hour = new Date().getHours();
  const greeting = getGreeting(hour);
  const name = firstName(session);

  useEffect(() => {
    getPendingEvidenceCount().then(setPendingCount).catch(() => undefined);
    if (session?.accessToken) {
      flushPendingEvidence(session).catch(() => undefined);
    }
  }, [session]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={modern.background} />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.greeting}>{greeting},</Text>
          <Text style={styles.name}>{name} <Text style={styles.wave}>👋</Text></Text>
        </View>
        <TouchableOpacity style={styles.notifButton} onPress={() => navigation.navigate('MyReports')} accessibilityLabel="My Reports">
          {pendingCount > 0 && <View style={styles.notifDot} />}
          <Bell size={22} color={modern.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Subtitle */}
      <Text style={styles.subtitle}>How can I help you today?</Text>

      {/* Action Cards Grid */}
      <ScrollView contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
        <View style={styles.row}>
          <ActionCard
            label="Report Pothole"
            icon={<Camera size={28} color={modern.cardBlueFg} strokeWidth={1.6} />}
            bg={modern.cardBlue}
            fg={modern.cardBlueFg}
            onPress={() => navigation.navigate('ReportingMode')}
          />
          <ActionCard
            label="My Reports"
            icon={<ListChecks size={28} color={modern.cardGreenFg} strokeWidth={1.6} />}
            bg={modern.cardGreen}
            fg={modern.cardGreenFg}
            onPress={() => navigation.navigate('MyReports')}
            badge={pendingCount}
          />
        </View>
        <View style={styles.row}>
          <ActionCard
            label="Road Map"
            icon={<MapPin size={28} color={modern.cardYellowFg} strokeWidth={1.6} />}
            bg={modern.cardYellow}
            fg={modern.cardYellowFg}
            onPress={() => navigation.navigate('MapView')}
          />
          <ActionCard
            label="My Stats"
            icon={<BarChart3 size={28} color={modern.cardLavenderFg} strokeWidth={1.6} />}
            bg={modern.cardLavender}
            fg={modern.cardLavenderFg}
            onPress={() => navigation.navigate('Stats')}
          />
        </View>

        {pendingCount > 0 && (
          <TouchableOpacity
            style={styles.uploadBanner}
            onPress={() => flushPendingEvidence(session).then(() => getPendingEvidenceCount().then(setPendingCount))}
            activeOpacity={0.85}
          >
            <CloudUpload size={20} color={modern.cardOrangeFg} />
            <Text style={styles.uploadBannerText}>
              {pendingCount} report{pendingCount > 1 ? 's' : ''} waiting to upload — tap to retry
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.infoCard}>
          <Map size={16} color={modern.textSecondary} />
          <Text style={styles.infoCardText}>Andhra Pradesh road damage reporting</Text>
        </View>
      </ScrollView>

      {/* Bottom Pill Navigation */}
      <View style={styles.pillNav}>
        <TouchableOpacity style={styles.pillNavBtn} onPress={() => navigation.navigate('MapView')} accessibilityLabel="Map">
          <Map size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.pillNavDivider} />
        <TouchableOpacity style={styles.pillNavBtn} onPress={() => navigation.navigate('CitizenProfile')} accessibilityLabel="Profile">
          <UserRound size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const CARD_SIZE = 155;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: modern.background, paddingHorizontal: 20 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: 12, marginBottom: 4 },
  headerLeft: { flex: 1 },
  greeting: { fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.base, color: modern.textSecondary },
  name: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes['3xl'], color: modern.textPrimary, lineHeight: typography.sizes['3xl'] * 1.18 },
  wave: { fontSize: typography.sizes['2xl'] },
  notifButton: { width: 44, height: 44, borderRadius: radii.full, backgroundColor: modern.surface, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  notifDot: { position: 'absolute', top: 8, right: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: modern.destructive, borderWidth: 1.5, borderColor: modern.background, zIndex: 1 },
  subtitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes['2xl'], color: modern.textPrimary, marginBottom: 24, lineHeight: typography.sizes['2xl'] * 1.2 },
  grid: { paddingBottom: 24, gap: 14 },
  row: { flexDirection: 'row', gap: 14 },
  card: { flex: 1, minHeight: CARD_SIZE, borderRadius: radii['2xl'], padding: 18, justifyContent: 'space-between' },
  cardIconWrap: { width: 52, height: 52, borderRadius: radii.xl, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  cardLabel: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, lineHeight: typography.sizes.base * 1.3 },
  cardBadge: { position: 'absolute', top: 12, right: 12, minWidth: 20, height: 20, borderRadius: radii.full, backgroundColor: modern.destructive, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, zIndex: 1 },
  cardBadgeText: { fontFamily: typography.fontFamilyBold, fontSize: 11, color: '#FFFFFF' },
  uploadBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: modern.cardOrange, borderRadius: radii.xl, padding: 14 },
  uploadBannerText: { flex: 1, fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.sm, color: modern.cardOrangeFg },
  infoCard: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: modern.surface, borderRadius: radii.xl, paddingVertical: 12, paddingHorizontal: 14 },
  infoCardText: { fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.sm, color: modern.textSecondary },
  pillNav: { flexDirection: 'row', alignSelf: 'center', backgroundColor: modern.primary, borderRadius: radii.full, marginBottom: Platform.OS === 'android' ? 16 : 8, overflow: 'hidden' },
  pillNavBtn: { paddingHorizontal: 32, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  pillNavDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.15)', marginVertical: 10 },
});
