import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Camera, FolderOpen, ScanSearch, ShieldCheck, TriangleAlert } from 'lucide-react-native';
import { Card } from '../components/Card';
import { dark, radii, typography } from '../constants/theme';
import { detectPotholes, PotholeDetectionResult } from '../lib/potholeDetector';

export function PotholeDetectorScreen() {
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [result, setResult] = useState<PotholeDetectionResult | null>(null);
  const [detecting, setDetecting] = useState(false);

  const pickImage = async (fromCamera: boolean) => {
    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert('Permission needed', 'Camera or gallery access is required');
      return;
    }

    const picked = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.9 })
      : await ImagePicker.launchImageLibraryAsync({ quality: 0.9 });

    if (picked.canceled || !picked.assets[0]) {
      return;
    }

    const uri = picked.assets[0].uri;
    setImageUri(uri);
    setResult(null);
    setDetecting(true);

    try {
      const detected = await detectPotholes(uri);
      setResult(detected);
    } catch (err) {
      Alert.alert('Detection failed', err instanceof Error ? err.message : 'Could not run pothole detection');
    } finally {
      setDetecting(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <ScanSearch size={34} color={dark.primary} />
        <Text style={styles.title}>Pothole Detector</Text>
        <Text style={styles.subtitle}>Run the AI model directly on this phone</Text>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionButton} onPress={() => pickImage(true)} activeOpacity={0.8}>
          <Camera size={24} color={dark.textPrimary} />
          <Text style={styles.actionText}>Camera</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionButton} onPress={() => pickImage(false)} activeOpacity={0.8}>
          <FolderOpen size={24} color={dark.textPrimary} />
          <Text style={styles.actionText}>Gallery</Text>
        </TouchableOpacity>
      </View>

      {imageUri && (
        <Image source={{ uri: imageUri }} style={styles.preview} />
      )}

      {detecting && (
        <Card style={styles.resultCard}>
          <ActivityIndicator size="large" color={dark.primary} />
          <Text style={styles.resultTitle}>Detecting...</Text>
        </Card>
      )}

      {result && (
        <Card style={styles.resultCard}>
          <View style={[styles.resultIcon, result.isPothole ? styles.detectedIcon : styles.clearIcon]}>
            {result.isPothole ? (
              <TriangleAlert size={28} color="#fff" />
            ) : (
              <ShieldCheck size={28} color="#fff" />
            )}
          </View>
          <Text style={styles.resultTitle}>
            {result.isPothole ? 'Pothole detected' : 'No pothole detected'}
          </Text>
          <Text style={styles.confidence}>
            Confidence {(result.confidence * 100).toFixed(1)}%
          </Text>
          <Text style={styles.detail}>
            Objects found: {result.detections.length}
          </Text>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: dark.background,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  hero: {
    alignItems: 'center',
    paddingVertical: 36,
    gap: 10,
  },
  title: {
    fontFamily: typography.fontFamilyBold,
    fontSize: typography.sizes['3xl'],
    color: dark.heading,
  },
  subtitle: {
    fontFamily: typography.fontFamilyRegular,
    fontSize: typography.sizes.base,
    color: dark.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  actionButton: {
    flex: 1,
    height: 96,
    borderRadius: radii.xl,
    backgroundColor: dark.surface,
    borderColor: dark.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionText: {
    fontFamily: typography.fontFamilyMedium,
    fontSize: typography.sizes.base,
    color: dark.textPrimary,
  },
  preview: {
    width: '100%',
    height: 280,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: dark.border,
  },
  resultCard: {
    alignItems: 'center',
    padding: 24,
    gap: 10,
  },
  resultIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detectedIcon: {
    backgroundColor: dark.primary,
  },
  clearIcon: {
    backgroundColor: dark.success,
  },
  resultTitle: {
    fontFamily: typography.fontFamilyBold,
    fontSize: typography.sizes.xl,
    color: dark.heading,
  },
  confidence: {
    fontFamily: typography.fontFamilyMedium,
    fontSize: typography.sizes.base,
    color: dark.textPrimary,
  },
  detail: {
    fontFamily: typography.fontFamilyRegular,
    fontSize: typography.sizes.sm,
    color: dark.textSecondary,
  },
});
