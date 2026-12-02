import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { ArrowLeft, Award, CheckCircle2, Flame, MapPin, Route, Shield, Star, Target, TrendingUp, XCircle, Zap } from "lucide-react-native";
import { modern, radii, typography } from "../constants/theme";
import { CitizenSession } from "../lib/citizenSession";
import { CitizenReportItem, getCitizenReports } from "../lib/reportsApi";

interface StatsScreenProps {
  navigation: { goBack: () => void };
  session: CitizenSession;
}

function computeStreak(reports: CitizenReportItem[]): number {
  const serverReports = reports.filter((r) => r.source === "server");
  if (serverReports.length === 0) return 0;
  const days = new Set(serverReports.map((r) => { const d = new Date(r.createdAt); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }));
  let streak = 0;
  const today = new Date();
  for (let i = 0; i < 365; i++) {
    const d = new Date(today); d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (days.has(key)) { streak++; } else if (i > 0) { break; }
  }
  return streak;
}

export function StatsScreen({ navigation, session }: StatsScreenProps) {
  const [reports, setReports] = useState<CitizenReportItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    setIsLoading(true);
    getCitizenReports(session).then((result) => setReports(result.reports)).finally(() => setIsLoading(false));
  }, [session]));

  const serverReports = reports.filter((r) => r.source === "server");
  const total = reports.length;
  const verified = serverReports.filter((r) => r.status === "verified" || r.status === "fixed").length;
  const rejected = serverReports.filter((r) => r.status === "rejected").length;
  const pending = serverReports.filter((r) => r.status === "pending").length;
  const fixed = serverReports.filter((r) => r.status === "fixed").length;
  const roadMode = serverReports.filter((r) => r.mode === "road").length;
  const accuracy = (verified + rejected) > 0 ? Math.round((verified / (verified + rejected)) * 100) : 0;
  const streak = computeStreak(reports);

  const badges = [
    { id: "first", icon: <Star size={22} color={total >= 1 ? "#F5C518" : modern.textSecondary} />, title: "First Report", description: "Submit your first pothole report", unlocked: total >= 1 },
    { id: "ten", icon: <Award size={22} color={total >= 10 ? "#F5C518" : modern.textSecondary} />, title: "10 Reports", description: "Submit 10 pothole reports", unlocked: total >= 10 },
    { id: "road_warrior", icon: <Route size={22} color={roadMode >= 3 ? "#2D6A2D" : modern.textSecondary} />, title: "Road Warrior", description: "Complete 3 road coverage videos", unlocked: roadMode >= 3 },
    { id: "accuracy_ace", icon: <Target size={22} color={accuracy >= 80 && (verified + rejected) >= 3 ? "#CC3300" : modern.textSecondary} />, title: "Accuracy Ace", description: "Achieve 80%+ acceptance rate (min 3 reviewed)", unlocked: accuracy >= 80 && (verified + rejected) >= 3 },
    { id: "fixer", icon: <Shield size={22} color={fixed >= 1 ? "#2D6A2D" : modern.textSecondary} />, title: "Road Fixer", description: "Have a pothole you reported get fixed", unlocked: fixed >= 1 },
    { id: "streak_3", icon: <Flame size={22} color={streak >= 3 ? "#CC3300" : modern.textSecondary} />, title: "3-Day Streak", description: "Report potholes 3 days in a row", unlocked: streak >= 3 },
    { id: "veteran", icon: <Zap size={22} color={total >= 50 ? "#F5C518" : modern.textSecondary} />, title: "Road Veteran", description: "Submit 50 reports total", unlocked: total >= 50 },
  ];

  const unlockedBadges = badges.filter((b) => b.unlocked).length;
  const nextMilestone = [1, 10, 50].find((m) => total < m) ?? 50;
  const milestoneProgress = Math.min(1, total / nextMilestone);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={navigation.goBack} accessibilityLabel="Back">
          <View style={styles.backCircle}>
            <ArrowLeft size={20} color="#FFFFFF" />
          </View>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Your Stats</Text>
        <View style={styles.backButton} />
      </View>
      {isLoading ? (
        <View style={styles.loading}><ActivityIndicator size="large" color={modern.primary} /></View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.streakBanner}>
            <Flame size={36} color={streak >= 1 ? "#CC3300" : modern.textSecondary} />
            <View><Text style={styles.streakNumber}>{streak}</Text><Text style={styles.streakLabel}>Day streak</Text></View>
            <View style={styles.streakRight}>
              <Text style={styles.streakDesc}>{streak === 0 ? "Report today to start a streak!" : streak < 3 ? `${3 - streak} more day${3 - streak > 1 ? "s" : ""} to unlock 3-Day Streak badge` : "You're on fire! Keep it up!"}</Text>
            </View>
          </View>
          <View style={styles.statsGrid}>
            <View style={[styles.statCard, { backgroundColor: modern.cardBlue }]}><TrendingUp size={22} color={modern.cardBlueFg} /><Text style={[styles.statValue, { color: modern.cardBlueFg }]}>{total}</Text><Text style={[styles.statLabel, { color: modern.cardBlueFg }]}>Total Submitted</Text></View>
            <View style={[styles.statCard, { backgroundColor: modern.cardGreen }]}><CheckCircle2 size={22} color={modern.cardGreenFg} /><Text style={[styles.statValue, { color: modern.cardGreenFg }]}>{verified}</Text><Text style={[styles.statLabel, { color: modern.cardGreenFg }]}>Verified</Text></View>
            <View style={[styles.statCard, { backgroundColor: '#FEE2E2' }]}><XCircle size={22} color={modern.destructive} /><Text style={[styles.statValue, { color: modern.destructive }]}>{rejected}</Text><Text style={[styles.statLabel, { color: modern.destructive }]}>Rejected</Text></View>
            <View style={[styles.statCard, { backgroundColor: modern.cardLavender }]}><MapPin size={22} color={modern.cardLavenderFg} /><Text style={[styles.statValue, { color: modern.cardLavenderFg }]}>{pending}</Text><Text style={[styles.statLabel, { color: modern.cardLavenderFg }]}>Pending</Text></View>
            <View style={[styles.statCard, { backgroundColor: modern.cardYellow }]}><Route size={22} color={modern.cardYellowFg} /><Text style={[styles.statValue, { color: modern.cardYellowFg }]}>{roadMode}</Text><Text style={[styles.statLabel, { color: modern.cardYellowFg }]}>Road Videos</Text></View>
            <View style={[styles.statCard, { backgroundColor: modern.cardOrange }]}><Target size={22} color={modern.cardOrangeFg} /><Text style={[styles.statValue, { color: modern.cardOrangeFg }]}>{accuracy}%</Text><Text style={[styles.statLabel, { color: modern.cardOrangeFg }]}>Accuracy</Text></View>
          </View>
          <View style={styles.progressSection}>
            <View style={styles.progressHeader}>
              <Text style={styles.progressTitle}>Progress to {nextMilestone} Reports</Text>
              <Text style={styles.progressCount}>{total} / {nextMilestone}</Text>
            </View>
            <View style={styles.progressBar}><View style={[styles.progressFill, { width: `${milestoneProgress * 100}%` as any }]} /></View>
          </View>
          <View style={styles.badgesSection}>
            <View style={styles.badgesHeader}>
              <Text style={styles.badgesTitle}>Badges</Text>
              <Text style={styles.badgesCount}>{unlockedBadges} / {badges.length} unlocked</Text>
            </View>
            <View style={styles.badgesGrid}>
              {badges.map((badge) => (
                <View key={badge.id} style={[styles.badgeCard, badge.unlocked ? styles.badgeUnlocked : styles.badgeLocked]}>
                  <View style={styles.badgeIconWrap}>{badge.icon}</View>
                  <Text style={[styles.badgeTitle, !badge.unlocked && styles.badgeTitleLocked]}>{badge.title}</Text>
                  <Text style={styles.badgeDesc} numberOfLines={2}>{badge.description}</Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: modern.background },
  header: { height: 64, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderColor: modern.border, backgroundColor: modern.surface },
  backButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  backCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: modern.primary, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xl, color: modern.heading },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  streakBanner: { flexDirection: "row", alignItems: "center", gap: 14, padding: 18, borderRadius: radii.lg, borderWidth: 1, borderColor: modern.cardOrange, backgroundColor: modern.cardOrange },
  streakNumber: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes["3xl"], color: modern.cardOrangeFg },
  streakLabel: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.cardOrangeFg },
  streakRight: { flex: 1 },
  streakDesc: { fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.sm, color: modern.cardOrangeFg },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statCard: {
    flex: 1,
    minWidth: "29%",
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 0,
    alignItems: "center",
    gap: 6,
    shadowColor: modern.shadow,
    shadowOpacity: 1,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 2,
  },
  statValue: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes["2xl"], color: modern.heading },
  statLabel: { fontFamily: typography.fontFamilyMedium, fontSize: 11, color: modern.textSecondary, textAlign: "center" },
  progressSection: { padding: 16, borderRadius: radii.lg, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.surface, gap: 10 },
  progressHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  progressTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.textPrimary },
  progressCount: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.primary },
  progressBar: { height: 10, borderRadius: 5, backgroundColor: modern.border, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 5, backgroundColor: modern.primary },
  badgesSection: { gap: 12 },
  badgesHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  badgesTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.lg, color: modern.heading },
  badgesCount: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.sm, color: modern.primary },
  badgesGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  badgeCard: {
    width: "47%",
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
    backgroundColor: modern.background,
    shadowColor: modern.shadow,
    shadowOpacity: 1,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 2,
  },
  badgeUnlocked: { borderColor: modern.borderStrong },
  badgeLocked: { borderColor: modern.border, backgroundColor: modern.mutedSurface, opacity: 0.5 },
  badgeIconWrap: { width: 36, height: 36, borderRadius: 18, backgroundColor: modern.mutedSurface, alignItems: "center", justifyContent: "center" },
  badgeTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.heading },
  badgeTitleLocked: { color: modern.textSecondary },
  badgeDesc: { fontFamily: typography.fontFamilyRegular, fontSize: 11, color: modern.textSecondary, lineHeight: 15 },
});

