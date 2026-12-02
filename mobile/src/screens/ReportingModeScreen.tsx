import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, ChevronLeft, Route } from 'lucide-react-native';
import { modern, radii, typography } from '../constants/theme';

interface ReportingModeScreenProps {
  navigation: { goBack: () => void; navigate: (screen: string, params?: { mode: 'single' | 'road' }) => void };
}

export function ReportingModeScreen({ navigation }: ReportingModeScreenProps) {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backButton} onPress={navigation.goBack} accessibilityLabel="Back">
          <ChevronLeft size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <Text style={styles.heading}>What would you{"\n"}like to report?</Text>

      <View style={styles.options}>
        <TouchableOpacity
          accessibilityLabel="Photograph one pothole"
          style={[styles.card, { backgroundColor: modern.cardBlue }]}
          activeOpacity={0.80}
          onPress={() => navigation.navigate('EvidenceCapture', { mode: 'single' })}
        >
          <View style={styles.iconCircle}>
            <Camera size={42} color={modern.cardBlueFg} strokeWidth={1.5} />
          </View>
          <Text style={[styles.cardLabel, { color: modern.cardBlueFg }]}>One pothole</Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityLabel="Record a whole road"
          style={[styles.card, { backgroundColor: modern.cardGreen }]}
          activeOpacity={0.80}
          onPress={() => navigation.navigate('EvidenceCapture', { mode: 'road' })}
        >
          <View style={styles.iconCircle}>
            <Route size={42} color={modern.cardGreenFg} strokeWidth={1.5} />
          </View>
          <Text style={[styles.cardLabel, { color: modern.cardGreenFg }]}>Whole road</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: modern.background, padding: 20, paddingBottom: 28 },
  topBar: { marginBottom: 20 },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: radii.full,
    backgroundColor: modern.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    fontFamily: typography.fontFamilyBold,
    fontSize: typography.sizes['3xl'],
    color: modern.heading,
    lineHeight: typography.sizes['3xl'] * 1.15,
    marginBottom: 28,
  },
  options: { flex: 1, flexDirection: 'row', gap: 14 },
  card: {
    flex: 1,
    borderRadius: radii['2xl'],
    padding: 20,
    justifyContent: 'space-between',
    minHeight: 220,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardLabel: {
    fontFamily: typography.fontFamilyBold,
    fontSize: typography.sizes.xl,
  },
});
