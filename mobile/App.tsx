import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, StatusBar, StyleSheet, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { modern } from './src/constants/theme';
import { CitizenLoginScreen } from './src/screens/CitizenLoginScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { PotholeMapScreen } from './src/screens/PotholeMapScreen';
import { ReportingModeScreen } from './src/screens/ReportingModeScreen';
import { EvidenceCaptureScreen } from './src/screens/EvidenceCaptureScreen';
import { CitizenProfileScreen } from './src/screens/CitizenProfileScreen';
import { MyReportsScreen } from './src/screens/MyReportsScreen';
import { StatsScreen } from './src/screens/StatsScreen';
import { CitizenSession, clearCitizenSession, readCitizenSession, saveCitizenSession, updateStoredCitizenProfile } from './src/lib/citizenSession';
import { CitizenAuthResult, CitizenProfile, endCitizenSession, hasCitizenAuthServer, refreshCitizenSession } from './src/lib/citizenAuth';
import { pruneOrphanedEvidence } from './src/lib/evidenceQueue';
import { startNetworkAutoFlusher } from './src/lib/evidenceUpload';

const Stack = createNativeStackNavigator();

export default function App() {
  const [session, setSession] = useState<CitizenSession | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);

  useEffect(() => {
    void pruneOrphanedEvidence().catch(() => undefined);
    readCitizenSession()
      .then(async (storedSession) => {
        // A server-configured build cannot use the old offline development token.
        if (hasCitizenAuthServer() && storedSession?.accessToken?.startsWith('development-')) {
          await clearCitizenSession();
          setSession(null);
          return;
        }
        setSession(storedSession);
        if (storedSession?.refreshToken) {
          void refreshCitizenSession(storedSession.refreshToken)
            .then(async (refreshed) => {
              if (refreshed) setSession(await saveCitizenSession(refreshed));
            })
            .catch(async () => {
              // A newer login on another device supersedes this refresh token.
              await clearCitizenSession();
              setSession(null);
            });
        }
      })
      .finally(() => setIsLoadingSession(false));
  }, []);

  useEffect(() => {
    if (!session?.refreshToken || !hasCitizenAuthServer()) return;

    let active = true;
    const checkSession = async () => {
      try {
        const refreshed = await refreshCitizenSession(session.refreshToken!);
        if (active && refreshed) setSession(await saveCitizenSession(refreshed));
      } catch {
        if (active) {
          await clearCitizenSession();
          setSession(null);
        }
      }
    };

    const interval = setInterval(checkSession, 60_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [session?.refreshToken]);

  // Security Phase 3: Check session validity when app returns to foreground
  useEffect(() => {
    if (!session?.refreshToken || !hasCitizenAuthServer()) return;
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        void refreshCitizenSession(session.refreshToken!)
          .then(async (refreshed) => {
            if (refreshed) setSession(await saveCitizenSession(refreshed));
          })
          .catch(async () => {
            await clearCitizenSession();
            setSession(null);
          });
      }
    });
    return () => {
      subscription.remove();
    };
  }, [session?.refreshToken]);

  // Feature 1: Silent auto-flush queued evidence whenever internet reconnects
  useEffect(() => {
    const stopFlusher = startNetworkAutoFlusher(() => session);
    return () => stopFlusher();
  }, [session]);

  const authenticate = async (result: CitizenAuthResult) => {
    const nextSession = await saveCitizenSession(result);
    setSession(nextSession);
  };

  const updateProfile = async (profile: CitizenProfile) => {
    if (!session) return;
    setSession(await updateStoredCitizenProfile(session, profile));
  };

  const signOut = async () => {
    await endCitizenSession(session?.accessToken).catch(() => undefined);
    await clearCitizenSession();
    setSession(null);
  };

  if (isLoadingSession) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar barStyle="dark-content" backgroundColor={modern.background} />
        <ActivityIndicator size="large" color={modern.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
    <NavigationContainer>
      <StatusBar barStyle="dark-content" backgroundColor={modern.background} />
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: modern.background },
        }}
      >
        {session ? (
          <>
            <Stack.Screen name="Home">
              {(props) => <HomeScreen {...props} session={session} />}
            </Stack.Screen>
            <Stack.Screen name="MapView">
              {(props) => <PotholeMapScreen {...props} session={session} />}
            </Stack.Screen>
            <Stack.Screen name="CitizenProfile">
              {(props) => <CitizenProfileScreen navigation={props.navigation} session={session} onProfileUpdated={updateProfile} onSignOut={signOut} />}
            </Stack.Screen>
            <Stack.Screen name="MyReports">
              {(props) => <MyReportsScreen navigation={props.navigation} session={session} />}
            </Stack.Screen>
            <Stack.Screen name="Stats">
              {(props) => <StatsScreen navigation={props.navigation} session={session} />}
            </Stack.Screen>
            <Stack.Screen name="ReportingMode" component={ReportingModeScreen} />
            <Stack.Screen name="EvidenceCapture">
              {(props) => <EvidenceCaptureScreen navigation={props.navigation} route={props.route as { params: { mode: 'single' | 'road' } }} session={session} />}
            </Stack.Screen>
          </>
        ) : (
          <Stack.Screen name="CitizenLogin">
            {() => <CitizenLoginScreen onAuthenticated={authenticate} />}
          </Stack.Screen>
        )}
      </Stack.Navigator>
    </NavigationContainer>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: modern.background,
  },
});
