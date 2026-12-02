import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  LogOut,
  Mail,
  MapPin,
  Moon,
  ShieldCheck,
  Smartphone,
  UserRound,
} from 'lucide-react-native';
import { modern, radii, typography } from '../constants/theme';
import { changeCitizenPassword, CitizenProfile, updateCitizenProfile } from '../lib/citizenAuth';
import { CitizenSession } from '../lib/citizenSession';
import { clearUserPendingEvidence, getPendingEvidenceCount } from '../lib/evidenceQueue';

interface CitizenProfileScreenProps {
  navigation: { goBack: () => void };
  session: CitizenSession;
  onProfileUpdated: (profile: CitizenProfile) => Promise<void>;
  onSignOut: () => Promise<void>;
}

interface ProfileFieldProps {
  label: string;
  icon: React.ReactNode;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: 'default' | 'phone-pad' | 'email-address';
  autoCapitalize?: 'none' | 'words';
}

function ProfileField({
  label,
  icon,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  autoCapitalize = 'words',
}: ProfileFieldProps) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputShell}>
        {icon}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={modern.textSecondary}
          style={styles.input}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
        />
      </View>
    </View>
  );
}

export function CitizenProfileScreen({
  navigation,
  session,
  onProfileUpdated,
  onSignOut,
}: CitizenProfileScreenProps) {
  const [name, setName] = useState(session.user.name);
  const [phone, setPhone] = useState(session.user.phone || '');
  const [email, setEmail] = useState(session.user.email || '');
  const [stateName, setStateName] = useState(session.user.state || 'Andhra Pradesh');
  const [district, setDistrict] = useState(session.user.district || '');
  const [locality, setLocality] = useState(session.user.locality || '');
  const [isSaving, setIsSaving] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const saveProfile = async () => {
    const phoneDigits = phone.replace(/\D/g, '');
    if (name.trim().length < 2) {
      Alert.alert('Check your name', 'Enter your full name.');
      return;
    }
    if (phoneDigits.length !== 10 || !/^[6-9]/.test(phoneDigits)) {
      Alert.alert('Check mobile number', 'Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      Alert.alert('Check email', 'Enter a valid email address or leave it empty.');
      return;
    }

    setIsSaving(true);
    try {
      const profile = await updateCitizenProfile(session.accessToken, {
        name: name.trim(),
        phone: phoneDigits,
        email: email.trim() || null,
        state: stateName.trim() || null,
        district: district.trim() || null,
        locality: locality.trim() || null,
      });
      await onProfileUpdated(profile);
      Alert.alert('Profile updated', 'Your details have been saved.');
    } catch (cause) {
      Alert.alert('Could not save', cause instanceof Error ? cause.message : 'Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const changePassword = async () => {
    if (currentPassword.length < 8 || newPassword.length < 8) {
      Alert.alert('Check passwords', 'Passwords must contain at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Passwords do not match', 'Enter the same new password in both fields.');
      return;
    }
    setIsChangingPassword(true);
    try {
      await changeCitizenPassword(session.accessToken, currentPassword, newPassword);
      Alert.alert('Password changed', 'Sign in again with your new password.', [
        { text: 'OK', onPress: () => void onSignOut() },
      ]);
    } catch (cause) {
      Alert.alert('Could not change password', cause instanceof Error ? cause.message : 'Please try again.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const confirmSignOut = async () => {
    const unsentCount = await getPendingEvidenceCount(session.user.id);
    if (unsentCount > 0) {
      Alert.alert(
        'Sign out?',
        `You have ${unsentCount} unsent report${unsentCount > 1 ? 's' : ''} saved offline for ${session.name || 'this account'}.\n\nOther accounts will not see them. Would you like to keep them for when you sign back in, or clear them?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Keep drafts',
            onPress: () => void onSignOut(),
          },
          {
            text: 'Clear drafts & Sign out',
            style: 'destructive',
            onPress: async () => {
              await clearUserPendingEvidence(session.user.id);
              await onSignOut();
            },
          },
        ]
      );
    } else {
      Alert.alert('Sign out?', 'Are you sure you want to sign out?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: () => void onSignOut() },
      ]);
    }
  };

  const passwordField = (
    value: string,
    onChangeText: (value: string) => void,
    placeholder: string
  ) => (
    <View style={styles.inputShell}>
      <ShieldCheck size={20} color={modern.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={modern.textSecondary}
        style={styles.input}
        secureTextEntry={!showPasswords}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TouchableOpacity
        accessibilityLabel={showPasswords ? 'Hide passwords' : 'Show passwords'}
        style={styles.iconButton}
        onPress={() => setShowPasswords((visible) => !visible)}
      >
        {showPasswords ? <EyeOff size={20} color={modern.textSecondary} /> : <Eye size={20} color={modern.textSecondary} />}
      </TouchableOpacity>
    </View>
  );

  const [isDarkMode, setIsDarkMode] = useState(false);

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.select({ ios: 'padding', default: undefined })}
      >
        <View style={styles.header}>
          <TouchableOpacity accessibilityLabel="Back to map" style={styles.headerButton} onPress={navigation.goBack}>
            <ArrowLeft size={23} color={modern.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Profile</Text>
          <TouchableOpacity accessibilityLabel="Save profile" style={styles.saveIconButton} onPress={() => void saveProfile()} disabled={isSaving}>
            <Check size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.identity}>
            <View style={styles.avatar}>
              <UserRound size={42} color={modern.cardLavenderFg} />
            </View>
            <Text style={styles.identityName}>{name || 'Citizen'}</Text>
            <Text style={styles.identityPhone}>{phone || 'Add mobile number'}</Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Personal details</Text>
            <ProfileField label="Name" icon={<UserRound size={20} color={modern.textSecondary} />} value={name} onChangeText={setName} placeholder="Full name" />
            <ProfileField label="Mobile" icon={<Smartphone size={20} color={modern.textSecondary} />} value={phone} onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))} placeholder="Mobile number" keyboardType="phone-pad" autoCapitalize="none" />
            <ProfileField label="Email" icon={<Mail size={20} color={modern.textSecondary} />} value={email} onChangeText={setEmail} placeholder="Email (optional)" keyboardType="email-address" autoCapitalize="none" />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Home area</Text>
            <ProfileField label="State" icon={<MapPin size={20} color={modern.textSecondary} />} value={stateName} onChangeText={setStateName} placeholder="State" />
            <ProfileField label="District" icon={<MapPin size={20} color={modern.textSecondary} />} value={district} onChangeText={setDistrict} placeholder="District" />
            <ProfileField label="City or village" icon={<MapPin size={20} color={modern.textSecondary} />} value={locality} onChangeText={setLocality} placeholder="City or village" />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Appearance</Text>
            <View style={styles.toggleRow}>
              <View style={styles.toggleLabelGroup}>
                <Moon size={20} color={modern.textPrimary} />
                <Text style={styles.toggleLabel}>Dark theme (Retro)</Text>
              </View>
              <Switch
                value={isDarkMode}
                onValueChange={setIsDarkMode}
                trackColor={{ false: modern.border, true: modern.primary }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          <TouchableOpacity style={styles.passwordHeader} onPress={() => setPasswordOpen((open) => !open)}>
            <View style={styles.passwordTitle}>
              <ShieldCheck size={22} color={modern.primary} />
              <Text style={styles.sectionTitle}>Change password</Text>
            </View>
            {passwordOpen ? <ChevronUp size={21} color={modern.textSecondary} /> : <ChevronDown size={21} color={modern.textSecondary} />}
          </TouchableOpacity>

          {passwordOpen && (
            <View style={styles.passwordFields}>
              {passwordField(currentPassword, setCurrentPassword, 'Current password')}
              {passwordField(newPassword, setNewPassword, 'New password')}
              {passwordField(confirmPassword, setConfirmPassword, 'Confirm new password')}
              <TouchableOpacity
                style={[styles.primaryButton, isChangingPassword && styles.disabledButton]}
                onPress={() => void changePassword()}
                disabled={isChangingPassword}
              >
                <ShieldCheck size={20} color="#FFFFFF" />
                <Text style={styles.primaryButtonText}>{isChangingPassword ? 'Please wait' : 'Update password'}</Text>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity
            style={[styles.primaryButton, isSaving && styles.disabledButton]}
            onPress={() => void saveProfile()}
            disabled={isSaving}
          >
            <Check size={20} color="#FFFFFF" />
            <Text style={styles.primaryButtonText}>{isSaving ? 'Saving' : 'Save details'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.signOutButton} onPress={confirmSignOut}>
            <LogOut size={20} color={modern.destructive} />
            <Text style={styles.signOutText}>Sign out</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: modern.background },
  header: { height: 64, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: modern.border, backgroundColor: modern.background },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full, backgroundColor: modern.surface },
  saveIconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: modern.primary },
  headerTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xl, color: modern.heading },
  content: { padding: 20, paddingBottom: 44, gap: 22 },
  identity: { alignItems: 'center', gap: 5, paddingVertical: 8 },
  avatar: { width: 82, height: 82, borderRadius: 41, alignItems: 'center', justifyContent: 'center', backgroundColor: modern.cardLavender },
  identityName: { marginTop: 5, fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xl, color: modern.heading },
  identityPhone: { fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.sm, color: modern.textSecondary },
  section: { gap: 11 },
  sectionTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: modern.heading },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderRadius: radii.xl, backgroundColor: modern.surface, borderWidth: 1, borderColor: modern.border },
  toggleLabelGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toggleLabel: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.sm, color: modern.textPrimary },
  fieldGroup: { gap: 6 },
  label: { marginLeft: 2, fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.textSecondary },
  inputShell: { minHeight: 54, paddingLeft: 14, paddingRight: 6, borderRadius: radii.xl, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.inputBg, flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, minHeight: 52, paddingVertical: 0, fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.base, color: modern.textPrimary },
  iconButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  passwordHeader: { minHeight: 58, paddingHorizontal: 14, borderRadius: radii.xl, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  passwordTitle: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  passwordFields: { gap: 11 },
  primaryButton: { minHeight: 54, paddingHorizontal: 18, borderRadius: radii.full, backgroundColor: modern.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  primaryButtonText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: '#FFFFFF' },
  disabledButton: { opacity: 0.55 },
  signOutButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  signOutText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: modern.destructive },
});
