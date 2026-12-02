import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import NetInfo, { useNetInfo } from '@react-native-community/netinfo';
import { BarChart3, CalendarDays, Camera, CloudOff, CloudUpload, Home, ListChecks, LocateFixed, MapPinned, RefreshCw, Search, UserRound, X } from 'lucide-react-native';
import { OsmMap } from '../components/OsmMap';
import { getAndhraDirectoryOptions, isAndhraPradesh } from '../data/andhraDirectory';
import { AdministrativeAreaOption, AdministrativeLevel, getAdministrativeAreaOptions, getCurrentArea, getMapConfig, getMapReports, hasMapServer, MapArea, MapBounds, MapConfig, MapReportsResponse, PublicPotholeReport, searchMapAreas } from '../lib/mapApi';
import { modern, radii, typography } from '../constants/theme';
import { CitizenSession } from '../lib/citizenSession';
import { flushPendingEvidence } from '../lib/evidenceUpload';
import { getPendingEvidenceCount } from '../lib/evidenceQueue';

interface PotholeMapScreenProps {
  navigation: { navigate: (screen: string) => void };
  session: CitizenSession;
}
type PickerField = 'district' | 'mandal' | 'locality' | null;

const DEFAULT_SURVEYED_BOUNDS: MapBounds = {
  south: 12.0,
  north: 21.0,
  west: 76.5,
  east: 85.5,
};

const DEFAULT_SURVEYED_AREA: MapArea = {
  id: 'andhra-survey-region',
  name: 'Surveyed Region',
  displayName: 'Andhra Pradesh Pothole Survey Area',
  type: 'state',
  center: { latitude: 16.45, longitude: 80.50 },
  bounds: {
    south: 16.20,
    north: 16.65,
    west: 80.30,
    east: 80.65,
  },
  boundary: null,
};

export function PotholeMapScreen({ navigation, session }: PotholeMapScreenProps) {
  const network = useNetInfo();
  const mapServerConfigured = hasMapServer();
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const optionRequestGeneration = useRef(0);
  const [config, setConfig] = useState<MapConfig | null>(null);
  const [area, setArea] = useState<MapArea | null>(null);
  const [reports, setReports] = useState<PublicPotholeReport[]>([]);
  const [lastTenderedAt, setLastTenderedAt] = useState<string | null>(null);
  const [isCurrentArea, setIsCurrentArea] = useState(false);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [fitPotholes, setFitPotholes] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPickerVisible, setIsPickerVisible] = useState(false);
  const [activeField, setActiveField] = useState<PickerField>(null);
  const [isFromCache, setIsFromCache] = useState(false);
  const stateName = 'Andhra Pradesh';
  const [districtText, setDistrictText] = useState('');
  const [mandalText, setMandalText] = useState('');
  const [localityText, setLocalityText] = useState('');
  const [districtOption, setDistrictOption] = useState<AdministrativeAreaOption | null>(null);
  const [mandalOption, setMandalOption] = useState<AdministrativeAreaOption | null>(null);
  const [options, setOptions] = useState<AdministrativeAreaOption[]>([]);
  const [isLoadingOptions, setIsLoadingOptions] = useState(false);
  const [pendingEvidenceCount, setPendingEvidenceCount] = useState(0);
  const [headerActionsReady, setHeaderActionsReady] = useState(false);

  const refreshReports = useCallback(async (nextArea: MapArea) => {
    try {
      const response = await getMapReports(nextArea.bounds);
      setReports(response.reports);
      setLastTenderedAt(response.lastTenderedAt);
      setIsFromCache(response.fromCache === true);
      setError(null);
    } catch {
      setError('The map loaded, but live pothole reports could not be refreshed. Tap here to retry.');
    }
  }, []);

  const handleBoundsChange = useCallback(async (newBounds: MapBounds) => {
    try {
      const response = await getMapReports(newBounds);
      setReports((prev) => {
        const map = new Map(prev.map((r) => [r.id, r]));
        response.reports.forEach((r) => map.set(r.id, r));
        return Array.from(map.values());
      });
      if (response.lastTenderedAt) {
        setLastTenderedAt(response.lastTenderedAt);
      }
      setIsFromCache(response.fromCache === true);
    } catch {
      // Background viewport load failure: ignore gracefully
    }
  }, []);

  const checkUserLocationSilently = useCallback(async () => {
    try {
      const permission = await Location.getForegroundPermissionsAsync();
      if (permission.status === 'granted') {
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        setUserLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      }
    } catch {
      // Non-blocking background check
    }
  }, []);

  const loadUserGpsLocation = useCallback(async () => {
    const currentNetwork = await NetInfo.fetch();
    if (!currentNetwork.isConnected || currentNetwork.isInternetReachable === false) {
      setError('Map needs an internet connection for roads, place names, and live pothole reports.');
      return;
    }
    setIsRefreshing(true);
    setError(null);
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        permission = await Location.requestForegroundPermissionsAsync();
      }
      if (permission.status !== 'granted') {
        Alert.alert('Location Permission', 'Location permission is optional. Enable it to show your exact position on the map.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const coord = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      setUserLocation(coord);
      const response = await getCurrentArea(coord);
      setArea(response.area);
      setIsCurrentArea(true);
      setFitPotholes(false);
      await refreshReports(response.area);
    } catch (cause) {
      Alert.alert('Location Notice', cause instanceof Error ? cause.message : 'Could not retrieve device location.');
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshReports]);

  const focusOnPotholes = useCallback(() => {
    setArea(DEFAULT_SURVEYED_AREA);
    setIsCurrentArea(false);
    setFitPotholes(true);
    void refreshReports(DEFAULT_SURVEYED_AREA);
  }, [refreshReports]);

  useEffect(() => {
    const initialise = async () => {
      try {
        const mapConfig = await getMapConfig();
        setConfig(mapConfig);
        setArea(DEFAULT_SURVEYED_AREA);
        // Direct data access: loads potholes immediately across the active region without GPS blocker!
        const response = await getMapReports(DEFAULT_SURVEYED_BOUNDS);
        setReports(response.reports);
        setLastTenderedAt(response.lastTenderedAt);
        setIsFromCache(response.fromCache === true);
        setFitPotholes(true);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not connect to the map server.');
      }
      void checkUserLocationSilently();
    };
    void initialise();
  }, [checkUserLocationSilently]);

  useEffect(() => {
    if (!area) return;
    const timer = setInterval(() => { void refreshReports(area).catch(() => undefined); }, 45_000);
    return () => clearInterval(timer);
  }, [area, refreshReports]);

  const optionRequest = useMemo((): { level: AdministrativeLevel; query: string } | null => {
    if (activeField === 'district') return { level: 'district', query: districtText };
    if (activeField === 'mandal' && districtText.trim()) return { level: 'mandal', query: mandalText };
    if (activeField === 'locality' && districtText.trim() && mandalText.trim()) return { level: 'locality', query: localityText };
    return null;
  }, [activeField, districtText, localityText, mandalText]);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const generation = optionRequestGeneration.current + 1;
    optionRequestGeneration.current = generation;
    const usesBundledAndhraDirectory = !hasMapServer() && isAndhraPradesh(stateName);
    if (!optionRequest || (!usesBundledAndhraDirectory && optionRequest.query.trim().length < 2)) {
      setOptions([]);
      setIsLoadingOptions(false);
      return;
    }

    if (usesBundledAndhraDirectory) {
      setOptions(getAndhraDirectoryOptions({
        level: optionRequest.level,
        district: districtOption?.name || districtText,
        mandal: mandalOption?.name || mandalText,
        query: optionRequest.query,
      }));
      setIsLoadingOptions(false);
      return;
    }

    searchTimer.current = setTimeout(() => {
      setIsLoadingOptions(true);
      if (hasMapServer()) {
        void getAdministrativeAreaOptions({
          level: optionRequest.level,
          state: stateName,
          district: districtOption?.name || districtText,
          mandal: mandalOption?.name || mandalText,
          query: optionRequest.query,
        }).then((response) => {
          if (optionRequestGeneration.current === generation) setOptions(response.options);
        }).catch((cause) => {
          if (optionRequestGeneration.current === generation) {
            setOptions([]);
            setError(cause instanceof Error ? cause.message : 'Could not load area suggestions.');
          }
        }).finally(() => {
          if (optionRequestGeneration.current === generation) setIsLoadingOptions(false);
        });
        return;
      }

      const searchText = [optionRequest.query, optionRequest.level === 'locality' ? mandalText : '', optionRequest.level === 'mandal' ? districtText : '', stateName, 'India'].filter(Boolean).join(', ');
      void Location.geocodeAsync(searchText).then(async (locations) => {
        const choices = await Promise.all(locations.slice(0, 5).map(async (location, index) => {
          const address = await Location.reverseGeocodeAsync(location).then((items) => items[0]).catch(() => null);
          const name = optionRequest.level === 'district'
            ? address?.district || address?.subregion || address?.city || optionRequest.query
            : optionRequest.level === 'mandal'
              ? address?.subregion || address?.city || address?.district || optionRequest.query
              : address?.name || address?.city || address?.district || optionRequest.query;
          const detail = address?.formattedAddress || [address?.city, address?.district, address?.region, address?.country].filter(Boolean).join(', ') || 'Online map result';
          return { id: `device-${optionRequest.level}-${index}-${location.latitude}-${location.longitude}`, name, detail, type: optionRequest.level, latitude: location.latitude, longitude: location.longitude };
        }));
        const unique = Array.from(new Map(choices.map((choice) => [`${choice.name}-${choice.latitude}-${choice.longitude}`, choice])).values());
        if (optionRequestGeneration.current === generation) setOptions(unique);
      }).catch(() => {
        if (optionRequestGeneration.current === generation) setOptions([]);
      }).finally(() => {
        if (optionRequestGeneration.current === generation) setIsLoadingOptions(false);
      });
    }, 550);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
      if (optionRequestGeneration.current === generation) optionRequestGeneration.current += 1;
    };
  }, [districtOption?.name, districtText, mandalOption?.name, mandalText, optionRequest, stateName]);

  const chooseOption = async (option: AdministrativeAreaOption) => {
    if (activeField === 'district') {
      setDistrictText(option.name);
      setDistrictOption(option);
      setMandalText('');
      setMandalOption(null);
      setLocalityText('');
      setOptions([]);
      setActiveField('mandal');
      return;
    }
    if (activeField === 'mandal') {
      setMandalText(option.name);
      setMandalOption(option);
      setLocalityText('');
      setOptions([]);
      setActiveField('locality');
      return;
    }
    if (activeField !== 'locality') return;

    if (!hasMapServer()) {
      setLocalityText(option.name);
      const hasCoordinates = Math.abs(option.latitude) > 0.00001 || Math.abs(option.longitude) > 0.00001;
      await showTypedArea(option.name, hasCoordinates ? { latitude: option.latitude, longitude: option.longitude } : undefined);
      return;
    }
    if (!districtOption || !mandalOption) return;

    setLocalityText(option.name);
    setIsRefreshing(true);
    setOptions([]);
    setFitPotholes(false);
    try {
      const result = await searchMapAreas({
        state: stateName,
        district: districtOption.name,
        mandal: mandalOption.name,
        locality: option.name,
        type: option.type as 'city' | 'village' | 'mandal' | 'municipality' | 'panchayat',
      });
      if (!result.areas.length) throw new Error('The selected area boundary is not available yet.');
      const nextArea = result.areas[0];
      setArea(nextArea);
      setIsCurrentArea(false);
      setReports([]);
      setLastTenderedAt(null);
      setIsPickerVisible(false);
      setActiveField(null);
      await refreshReports(nextArea);
    } catch (cause) {
      Alert.alert('Area unavailable', cause instanceof Error ? cause.message : 'Could not load the selected map area.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const showTypedArea = async (localityOverride?: string, knownCoordinate?: { latitude: number; longitude: number }) => {
    const selectedLocality = localityOverride || localityText;
    const placeName = [selectedLocality, mandalText, districtText, stateName, 'India'].filter(Boolean).join(', ');
    if (!districtText.trim() && !mandalText.trim() && !localityText.trim()) {
      Alert.alert('Enter an area', 'Enter at least a district, mandal, city, village, or region name.');
      return;
    }
    setIsRefreshing(true);
    setFitPotholes(false);
    try {
      const locations = knownCoordinate ? [] : await Location.geocodeAsync(placeName);
      if (!knownCoordinate && !locations.length) throw new Error('No map location was found for those details. Check the spelling and try again.');
      const coordinate = knownCoordinate || { latitude: locations[0].latitude, longitude: locations[0].longitude };
      const response = await getCurrentArea(coordinate);
      const nextArea: MapArea = {
        ...response.area,
        id: `typed-${placeName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name: selectedLocality || mandalText || districtText,
        displayName: placeName,
      };
      setArea(nextArea);
      setIsCurrentArea(false);
      setReports([]);
      setLastTenderedAt(null);
      setIsPickerVisible(false);
      setActiveField(null);
      await refreshReports(nextArea);
    } catch (cause) {
      Alert.alert('Area unavailable', cause instanceof Error ? cause.message : 'Could not open the selected area.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const tenderedDate = lastTenderedAt ? new Date(lastTenderedAt).toLocaleDateString() : '-';
  const fieldHint = activeField === 'locality' ? 'Type village or city' : activeField === 'mandal' ? 'Type mandal' : 'Type district';

  const activeFieldValue = activeField === 'district' ? districtText : activeField === 'mandal' ? mandalText : localityText;
  const activeFieldLabel = activeField === 'district' ? 'District' : activeField === 'mandal' ? 'Mandal' : 'Village / city';

  const updateActiveFieldValue = (value: string) => {
    if (activeField === 'district') {
      setDistrictText(value);
      setDistrictOption(null);
      setMandalText('');
      setMandalOption(null);
      setLocalityText('');
      return;
    }
    if (activeField === 'mandal') {
      setMandalText(value);
      setMandalOption(null);
      setLocalityText('');
      return;
    }
    if (activeField === 'locality') setLocalityText(value);
  };

  useFocusEffect(useCallback(() => {
    let active = true;
    const syncPending = async () => {
      const before = await getPendingEvidenceCount();
      if (active) setPendingEvidenceCount(before);
      if (before > 0 && network.isConnected && network.isInternetReachable !== false) {
        await flushPendingEvidence(session);
        const after = await getPendingEvidenceCount();
        if (active) setPendingEvidenceCount(after);
      }
    };
    void syncPending();
    return () => { active = false; };
  }, [network.isConnected, network.isInternetReachable, session]));

  useFocusEffect(useCallback(() => {
    setHeaderActionsReady(false);
    const timer = setTimeout(() => setHeaderActionsReady(true), 400);
    return () => clearTimeout(timer);
  }, []));

  const renderSuggestionOverlay = () => {
    if (!activeField) return null;
    return <View style={styles.suggestionOverlay}>
      <View style={styles.suggestionHeader}><Text style={styles.suggestionTitle}>{activeFieldLabel}</Text><TouchableOpacity accessibilityLabel="Close suggestions" style={styles.suggestionClose} onPress={() => setActiveField(null)}><X size={17} color={modern.textSecondary} /></TouchableOpacity></View>
      <TextInput autoFocus value={activeFieldValue} onChangeText={updateActiveFieldValue} placeholder={`Search ${activeFieldLabel.toLowerCase()}`} placeholderTextColor={modern.textSecondary} selectionColor={modern.primary} style={styles.suggestionInput} />
      <ScrollView style={styles.suggestionList} keyboardShouldPersistTaps="handled" nestedScrollEnabled showsVerticalScrollIndicator>
        {isLoadingOptions
            ? <ActivityIndicator style={styles.optionLoading} color={modern.primary} />
            : options.map((option) => <TouchableOpacity key={option.id} style={styles.optionRow} onPress={() => void chooseOption(option)}><View><Text style={styles.optionName}>{option.name}</Text><Text numberOfLines={1} style={styles.optionDetail}>{option.detail}</Text></View><Text style={styles.optionType}>{option.type}</Text></TouchableOpacity>)}
        {!isLoadingOptions && options.length === 0 && <Text style={styles.fieldHint}>{fieldHint}</Text>}
      </ScrollView>
    </View>;
  };

  return (
    <View style={styles.container}>
      {network.isConnected === false || network.isInternetReachable === false ? <View style={styles.loadingMap}><CloudOff size={46} color={modern.primary} /><Text style={styles.loadingText}>Internet needed</Text></View> : config && area ? <OsmMap area={area} config={config} reports={reports} showCurrentLocation={isCurrentArea} userLocation={userLocation} fitPotholes={fitPotholes} onBoundsChange={handleBoundsChange} /> : <View style={styles.loadingMap}><ActivityIndicator size="large" color={modern.primary} /><Text style={styles.loadingText}>{error || 'Loading map'}</Text></View>}

      <View style={styles.header}>
        <TouchableOpacity accessibilityLabel="Go Home" style={styles.headerButton} onPress={() => navigation.navigate('Home')}><Home size={22} color={modern.textPrimary} /></TouchableOpacity>
        <View style={styles.headerTitle}><Text numberOfLines={1} style={styles.headerHeading}>{area?.name || 'Map'}</Text></View>
        <TouchableOpacity accessibilityLabel="My location" style={styles.headerButton} onPress={() => void loadUserGpsLocation()} disabled={isRefreshing}><LocateFixed size={22} color={modern.textPrimary} /></TouchableOpacity>
        <TouchableOpacity accessibilityLabel="Open profile" style={styles.headerButton} onPress={() => navigation.navigate('CitizenProfile')} disabled={!headerActionsReady}><UserRound size={22} color={modern.textPrimary} /></TouchableOpacity>
      </View>

      {error && <TouchableOpacity style={styles.errorBanner} onPress={focusOnPotholes}><Text style={styles.errorText}>{error}</Text><RefreshCw size={17} color={modern.primary} /></TouchableOpacity>}
      {isFromCache && (
        <View style={styles.cacheBanner}>
          <CloudOff size={15} color={modern.cardOrangeFg} />
          <Text style={styles.cacheBannerText}>Offline mode: showing cached pothole markers</Text>
        </View>
      )}
      {!isPickerVisible && (
        <>
          <TouchableOpacity accessibilityLabel="Center on my location" style={styles.recenterGpsBubble} onPress={() => void loadUserGpsLocation()} disabled={isRefreshing}>
            <LocateFixed size={23} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity accessibilityLabel="Focus surveyed potholes" style={styles.focusPotholesBubble} onPress={focusOnPotholes}>
            <MapPinned size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity accessibilityLabel="Choose map area" style={styles.searchBubble} onPress={() => setIsPickerVisible(true)}>
            <Search size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </>
      )}
      {pendingEvidenceCount > 0 && <View accessibilityLabel={`${pendingEvidenceCount} reports waiting to upload`} style={styles.pendingBadge}><CloudUpload size={18} color="#FFFFFF" /><Text style={styles.pendingCount}>{pendingEvidenceCount}</Text></View>}

      <View style={styles.summaryBar}>
        <View style={styles.summaryItem}>{mapServerConfigured ? <MapPinned size={24} color={modern.primary} /> : <CloudOff size={24} color={modern.textSecondary} />}<View><Text style={styles.summaryCount}>{isRefreshing ? '...' : mapServerConfigured ? reports.length : '-'}</Text><Text style={styles.summaryLabel}>{mapServerConfigured ? (isFromCache ? 'Cached' : 'Potholes') : 'Server off'}</Text></View></View>
        <View style={styles.summaryItem}><CalendarDays size={23} color={modern.textSecondary} /><View><Text style={styles.tenderDateValue}>{tenderedDate}</Text><Text style={styles.tenderDateLabel}>Tender</Text></View></View>
      </View>

      <View style={styles.bottomNavigation}>
        <TouchableOpacity accessibilityLabel="Report pothole" style={styles.navigationItem} onPress={() => navigation.navigate('ReportingMode')}><Camera size={20} color="#FFFFFF" /><Text style={styles.navigationLabel}>Report</Text></TouchableOpacity>
        <TouchableOpacity accessibilityLabel="Stats" style={styles.statsNavigationItem} onPress={() => navigation.navigate('Stats')}><BarChart3 size={20} color={modern.textPrimary} /><Text style={styles.statsNavigationLabel}>Stats</Text></TouchableOpacity>
        <TouchableOpacity accessibilityLabel="My reports" style={styles.reportsNavigationItem} onPress={() => navigation.navigate('MyReports')}><ListChecks size={20} color={modern.textPrimary} /><Text style={styles.reportsNavigationLabel}>My reports</Text></TouchableOpacity>
      </View>

      <Modal visible={isPickerVisible} transparent animationType="fade" hardwareAccelerated onRequestClose={() => { setIsPickerVisible(false); setActiveField(null); }}><KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.select({ ios: 'padding', default: 'height' })}><View style={styles.sheet}>
        <View style={styles.sheetHeader}><View style={styles.sheetTitleRow}><MapPinned size={24} color={modern.primary} /><Text style={styles.sheetTitle}>Select Area</Text></View><TouchableOpacity accessibilityLabel="Close" style={styles.closeButton} onPress={() => { setIsPickerVisible(false); setActiveField(null); }}><X size={20} color={modern.textPrimary} /></TouchableOpacity></View>
        <View style={styles.sheetContent}>
          <Text style={styles.label}>State</Text>
          <View style={styles.selectField}><Text numberOfLines={1} style={styles.selectValue}>Andhra Pradesh</Text><MapPinned size={18} color={modern.primary} /></View>

          <Text style={styles.label}>District</Text>
          <TouchableOpacity style={styles.selectField} onPress={() => setActiveField('district')}><Text numberOfLines={1} style={districtText ? styles.selectValue : styles.selectPlaceholder}>{districtText || 'Select district'}</Text><Search size={18} color={modern.textSecondary} /></TouchableOpacity>

          <Text style={styles.label}>Mandal</Text>
          <TouchableOpacity style={styles.selectField} onPress={() => setActiveField('mandal')}><Text numberOfLines={1} style={mandalText ? styles.selectValue : styles.selectPlaceholder}>{mandalText || 'Select mandal'}</Text><Search size={18} color={modern.textSecondary} /></TouchableOpacity>

          <Text style={styles.label}>Village / city</Text>
          <TouchableOpacity style={styles.selectField} onPress={() => setActiveField('locality')}><Text numberOfLines={1} style={localityText ? styles.selectValue : styles.selectPlaceholder}>{localityText || 'Select place'}</Text><Search size={18} color={modern.textSecondary} /></TouchableOpacity>
        </View>
        {renderSuggestionOverlay()}
      </View></KeyboardAvoidingView></Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: modern.background },
  loadingMap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 30, backgroundColor: modern.surface },
  loadingText: { textAlign: 'center', fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.sm, color: modern.textSecondary },
  header: { position: 'absolute', top: Platform.select({ android: 38, default: 56 }), left: 14, right: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: modern.border, elevation: 3, shadowColor: modern.shadow, shadowOpacity: 1, shadowRadius: 6 },
  headerTitle: { flex: 1, minHeight: 44, paddingHorizontal: 14, borderRadius: radii.full, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: modern.border, justifyContent: 'center', elevation: 3, shadowColor: modern.shadow, shadowOpacity: 1, shadowRadius: 6 },
  headerHeading: { textAlign: 'center', fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: modern.heading },
  errorBanner: { position: 'absolute', top: Platform.select({ android: 96, default: 114 }), left: 20, right: 20, padding: 12, borderRadius: radii.xl, backgroundColor: modern.destructiveBg, borderWidth: 1, borderColor: modern.destructive, flexDirection: 'row', alignItems: 'center', gap: 10 },
  errorText: { flex: 1, fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.xs, color: modern.destructive },
  cacheBanner: { position: 'absolute', top: Platform.select({ android: 96, default: 114 }), left: 20, right: 20, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.xl, backgroundColor: modern.cardOrange, borderWidth: 1, borderColor: modern.cardOrangeFg, flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 10 },
  cacheBannerText: { flex: 1, fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.cardOrangeFg },
  recenterGpsBubble: { position: 'absolute', right: 18, bottom: 310, width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2563EB', elevation: 5, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 3.84 },
  focusPotholesBubble: { position: 'absolute', right: 18, bottom: 250, width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: modern.cardOrangeFg, elevation: 5 },
  searchBubble: { position: 'absolute', right: 18, bottom: 190, width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: modern.primary, elevation: 5 },
  pendingBadge: { position: 'absolute', left: 18, bottom: 166, minWidth: 54, height: 36, paddingHorizontal: 10, borderRadius: 18, backgroundColor: modern.cardOrange, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pendingCount: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.cardOrangeFg },
  summaryBar: { position: 'absolute', left: 0, right: 0, bottom: 76, minHeight: 74, paddingHorizontal: 22, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: modern.border },
  summaryItem: { minWidth: 126, flexDirection: 'row', alignItems: 'center', gap: 11 },
  summaryCount: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xl, color: modern.heading },
  summaryLabel: { marginTop: 1, fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.textSecondary },
  tenderDateLabel: { marginTop: 1, fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.textSecondary },
  tenderDateValue: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.base, color: modern.heading },
  bottomNavigation: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 76, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: modern.border },
  navigationItem: { flex: 1, height: 48, borderRadius: radii.full, backgroundColor: modern.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  statsNavigationItem: { flex: 1, height: 48, borderRadius: radii.full, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  statsNavigationLabel: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.textPrimary },
  reportsNavigationItem: { flex: 1.1, height: 48, borderRadius: radii.full, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  reportsNavigationLabel: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.textPrimary },
  navigationLabel: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: '#FFFFFF' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-start', paddingTop: Platform.select({ android: 32, default: 54 }), backgroundColor: 'rgba(0,0,0,0.40)' },
  sheet: { position: 'relative', maxHeight: '88%', paddingTop: 18, borderBottomLeftRadius: radii['2xl'], borderBottomRightRadius: radii['2xl'], backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: modern.border },
  sheetHeader: { paddingHorizontal: 20, paddingBottom: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  sheetTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.xl, color: modern.heading },
  closeButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: modern.surface },
  sheetContent: { paddingHorizontal: 20, paddingBottom: 30, gap: 8 },
  label: { marginTop: 8, fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.sm, color: modern.textPrimary },
  selectField: { minHeight: 50, paddingHorizontal: 13, borderRadius: radii.xl, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.inputBg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  selectValue: { flex: 1, fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.base, color: modern.textPrimary },
  selectPlaceholder: { flex: 1, fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.base, color: modern.textSecondary },
  suggestionOverlay: { position: 'absolute', zIndex: 20, elevation: 16, top: 92, left: 14, right: 14, maxHeight: 360, overflow: 'hidden', borderRadius: radii.xl, borderWidth: 1, borderColor: modern.border, backgroundColor: '#FFFFFF', shadowColor: modern.shadow, shadowOpacity: 1, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  suggestionHeader: { minHeight: 42, paddingLeft: 14, paddingRight: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: modern.border },
  suggestionTitle: { fontFamily: typography.fontFamilyBold, fontSize: typography.sizes.sm, color: modern.heading },
  suggestionClose: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  suggestionInput: { minHeight: 50, margin: 10, marginBottom: 6, paddingHorizontal: 13, borderRadius: radii.lg, borderWidth: 1, borderColor: modern.border, backgroundColor: modern.inputBg, color: modern.textPrimary, fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.base },
  suggestionList: { maxHeight: 250 },
  optionRow: { minHeight: 48, paddingHorizontal: 13, paddingVertical: 10, borderBottomWidth: 1, borderColor: modern.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  optionName: { flexShrink: 1, fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.sm, color: modern.textPrimary },
  optionDetail: { maxWidth: 250, marginTop: 2, fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.xs, color: modern.textSecondary },
  optionType: { textTransform: 'capitalize', fontFamily: typography.fontFamilyMedium, fontSize: typography.sizes.xs, color: modern.primary },
  optionLoading: { paddingVertical: 20 },
  fieldHint: { padding: 14, fontFamily: typography.fontFamilyRegular, fontSize: typography.sizes.xs, color: modern.textSecondary },
});
