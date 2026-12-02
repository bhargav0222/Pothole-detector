import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  ArrowRight,
  CircleHelp,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  MapPin,
  Smartphone,
  UserRound,
} from 'lucide-react-native';
import { modern, radii, typography } from '../constants/theme';
import {
  CitizenAuthResult,
  DEVELOPMENT_CITIZEN,
  hasCitizenAuthServer,
  loginCitizen,
  registerCitizen,
} from '../lib/citizenAuth';

interface CitizenLoginScreenProps {
  onAuthenticated: (result: CitizenAuthResult) => Promise<void>;
}

type AuthMode = 'login' | 'register';

function digits(value: string) {
  return value.replace(/\D/g, '').slice(0, 10);
}

interface FieldProps {
  icon: React.ReactNode;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: 'default' | 'phone-pad' | 'email-address';
  secureTextEntry?: boolean;
  rightAction?: React.ReactNode;
  autoCapitalize?: 'none' | 'sentences' | 'words';
}

function Field({
  icon,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  secureTextEntry,
  rightAction,
  autoCapitalize = 'sentences',
}: FieldProps) {
  return (
    <View style={styles.inputShell}>
      {icon}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={modern.textSecondary}
        style={styles.input}
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
      />
      {rightAction}
    </View>
  );
}

export function CitizenLoginScreen({ onAuthenticated }: CitizenLoginScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [stateName, setStateName] = useState('Andhra Pradesh');
  const [district, setDistrict] = useState('');
  const [locality, setLocality] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  };

  const submit = async () => {
    const cleanMobile = mobile.trim();
    // Security Phase 2: Strict input validation
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      Alert.alert('Check mobile number', 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
      return;
    }
    if (password.length < 8) {
      Alert.alert('Password too short', 'Use at least 8 characters.');
      return;
    }
    if (mode === 'register' && name.trim().length < 2) {
      Alert.alert('Enter your name', 'Your full name is required.');
      return;
    }
    const cleanEmail = email.trim();
    if (mode === 'register' && cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert('Check email', 'Enter a valid email address or leave it empty.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      Alert.alert('Passwords do not match', 'Enter the same password in both fields.');
      return;
    }

    setIsSubmitting(true);
    try {
      const finalEmail = cleanEmail || `citizen_${cleanMobile}@pothole.gov.in`;

      const result = mode === 'login'
        ? await loginCitizen(cleanMobile, password)
        : await registerCitizen({
          name: name.trim(),
          phone: cleanMobile,
          email: finalEmail,
          state: stateName.trim() || undefined,
          district: district.trim() || undefined,
          locality: locality.trim() || undefined,
          password,
        });
      await onAuthenticated(result);
    } catch (cause) {
      Alert.alert(
        mode === 'login' ? 'Sign in failed' : 'Could not create account',
        cause instanceof Error ? cause.message : 'Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const passwordAction = (
    <TouchableOpacity
      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
      style={styles.iconAction}
      onPress={() => setShowPassword((visible) => !visible)}
    >
      {showPassword ? <EyeOff size={21} color={modern.textSecondary} /> : <Eye size={21} color={modern.textSecondary} />}
    </TouchableOpacity>
  );

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.select({ ios: 'padding', default: undefined })}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brand}>
          <View style={styles.brandMark}>
            <MapPin size={32} color="#FFFFFF" />
          </View>
          <View>
            <Text style={styles.title}>Pothole Reporter</Text>
            <Text style={styles.subtitle}>Citizen access</Text>
          </View>
        </View>

        <View style={styles.modeSwitch}>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'login' }}
            style={[styles.modeButton, mode === 'login' && styles.modeButtonActive]}
            onPress={() => switchMode('login')}
          >
            <Text style={[styles.modeText, mode === 'login' && styles.modeTextActive]}>Sign in</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'register' }}
            style={[styles.modeButton, mode === 'register' && styles.modeButtonActive]}
            onPress={() => switchMode('register')}
          >
            <Text style={[styles.modeText, mode === 'register' && styles.modeTextActive]}>Create account</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.form}>
          {mode === 'register' && (
            <Field
              icon={<UserRound size={21} color={modern.textSecondary} />}
              value={name}
              onChangeText={setName}
              placeholder="Full name"
              autoCapitalize="words"
            />
          )}

          <Field
            icon={<Smartphone size={21} color={modern.textSecondary} />}
            value={mobile}
            onChangeText={(value) => setMobile(digits(value))}
            placeholder="Mobile number"
            keyboardType="phone-pad"
            autoCapitalize="none"
          />

          {mode === 'register' && (
            <>
              <Field
                icon={<Mail size={21} color={modern.textSecondary} />}
                value={email}
                onChangeText={setEmail}
                placeholder="Email (optional)"
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <Field
                icon={<MapPin size={21} color={modern.textSecondary} />}
                value={stateName}
                onChangeText={setStateName}
                placeholder="State"
                autoCapitalize="words"
              />
              <Field
                icon={<MapPin size={21} color={modern.textSecondary} />}
                value={district}
                onChangeText={setDistrict}
                placeholder="District (optional)"
                autoCapitalize="words"
              />
              <Field
                icon={<MapPin size={21} color={modern.textSecondary} />}
                value={locality}
                onChangeText={setLocality}
                placeholder="City or village (optional)"
                autoCapitalize="words"
              />
            </>
          )}

          <Field
            icon={<LockKeyhole size={21} color={modern.textSecondary} />}
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            rightAction={passwordAction}
          />

          {mode === 'register' && (
            <Field
              icon={<LockKeyhole size={21} color={modern.textSecondary} />}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Confirm password"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
          )}

          <TouchableOpacity
            accessibilityLabel={mode === 'login' ? 'Sign in' : 'Create account'}
            style={[styles.primaryButton, isSubmitting && styles.disabledButton]}
            onPress={() => void submit()}
            disabled={isSubmitting}
          >
            {mode === 'login'
              ? <LockKeyhole size={20} color="#FFFFFF" />
              : <UserRound size={20} color="#FFFFFF" />}
            <Text style={styles.primaryButtonText}>
              {isSubmitting ? 'Please wait' : mode === 'login' ? 'Sign in' : 'Create account'}
            </Text>
            <ArrowRight size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {mode === 'login' && !hasCitizenAuthServer() && (
          <TouchableOpacity
            accessibilityLabel="Development login details"
            style={styles.helpButton}
            onPress={() => Alert.alert(
              'Development login',
              `Mobile: ${DEVELOPMENT_CITIZEN.mobile}\nPassword: ${DEVELOPMENT_CITIZEN.password}`
            )}
          >
            <CircleHelp size={18} color={modern.textSecondary} />
            <Text style={styles.helpText}>Test login</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: modern.background },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 40, gap: 24 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  brandMark: { width: 56, height: 56, borderRadius: radii.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: modern.primary },
  title: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes['2xl'], color: modern.heading },
  subtitle: { marginTop: 3, fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.sm, color: modern.textSecondary },
  modeSwitch: { height: 48, padding: 4, borderRadius: radii.full, flexDirection: 'row', backgroundColor: modern.surface, borderWidth: 1, borderColor: modern.border },
  modeButton: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full },
  modeButtonActive: { backgroundColor: modern.primary },
  modeText: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.textSecondary },
  modeTextActive: { color: '#FFFFFF' },
  form: { gap: 12 },
  inputShell: { minHeight: 56, paddingLeft: 15, paddingRight: 8, borderRadius: radii.xl, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.inputBg, flexDirection: 'row', alignItems: 'center', gap: 11 },
  input: { flex: 1, minHeight: 54, paddingVertical: 0, fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.base, color: modern.textPrimary },
  iconAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  primaryButton: { minHeight: 56, marginTop: 6, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, borderRadius: radii.full, backgroundColor: modern.primary },
  disabledButton: { opacity: 0.55 },
  primaryButtonText: { flex: 1, textAlign: 'center', fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: '#FFFFFF' },
  helpButton: { alignSelf: 'center', minHeight: 42, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 7 },
  helpText: { fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.sm, color: modern.textSecondary },
});
