import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import MapView, { Circle, Marker, type LatLng } from 'react-native-maps';
import Slider from '@react-native-community/slider';
import * as Location from 'expo-location';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  type CSSAnimationKeyframes,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle as SvgCircle, Path } from 'react-native-svg';
import { distanceMeters, formatDistance } from '../geo';
import { missingPermission, warnMissing } from '../permissions';
import { searchEverywhere, searchPlaces, type Place } from '../places';
import { newId, upsertAlarm } from '../storage';
import { requestLocationPermissions, syncTracking } from '../tracking';
import { requestNotificationPermission } from '../alarm';
import { colors, fonts } from '../theme';
import {
  easeIn,
  easeOut,
  SLIDE_MS,
  slideDown,
  slideUp,
  springy,
  useSequence,
  useSpringNumber,
} from '../motion';
import { LiveCircle, useLiveCircle, usesLiveCircle } from '../components/LiveCircle';
import { Button, Icon, Mono, Perforation, Pin, PIN_HEIGHT, PIN_WIDTH, Title } from '../components/ui';
import { TourSpot } from '../components/Tour';
import { SAMPLE, SAMPLE_NAME, type TourStep } from '../tour';
import type { Alarm } from '../types';

const ISTANBUL = { latitude: 41.0082, longitude: 28.9784 };
/** Öneri için en az harf ve yazmaya ara verme süresi: her harfte istek gitmesin. */
const MIN_QUERY = 3;
const TYPING_PAUSE_MS = 400;
const PRESETS = [50, 100, 200, 500, 1000];
const MIN_RADIUS = 30;
const MAX_RADIUS = 3000;
/** Harita hazır olduğunu bildirmezse iniş en geç bu kadar sonra başlar. */
const MAP_WAIT_MS = 200;
const OPEN_MS = MAP_WAIT_MS + SLIDE_MS;
const RESULTS_IN = {
  animationName: {
    from: { opacity: 0, transform: [{ translateY: -10 }] },
    to: { opacity: 1, transform: [{ translateY: 0 }] },
  },
  animationDuration: 200,
  animationTimingFunction: easeOut,
} as const;
/** Kaydırıcı metre metre akar, bilete 10 metrelik adımlar yazılır. */
const roundRadius = (r: number) => Math.round(r / 10) * 10;

type Props = {
  /** Listenin yeri: bilet inerken liste aşağı kayar, dönerken geri çıkar. */
  slide: SharedValue<number>;
  editing: Alarm | null;
  /** Tanıtım turunun adımı: ekran örnek bir yerle açılır. Tur bitince null olur ve ekran kapanır. */
  tour?: TourStep | null;
  /** Bilet kesildi, liste geri gelebilir. Bu ekran bir süre daha görünür kalır. */
  onSaved: (alarm: Alarm) => void;
  onCancel: () => void;
  /** Çıkış hareketi bitti, ekran kaldırılabilir. */
  onClosed: () => void;
};

/** Pin yukarıdan düşüp zıplar. Android işareti resme çevirip kırptığı için orada yerinde büyür. */
const pinDrop: CSSAnimationKeyframes =
  Platform.OS === 'android'
    ? {
        '0%': { transform: [{ translateY: 0 }, { scaleX: 0.1 }, { scaleY: 0.1 }] },
        '60%': { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] },
        '75%': { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 0.8 }] },
        '100%': { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] },
      }
    : {
        '0%': { transform: [{ translateY: -190 }, { scaleX: 1 }, { scaleY: 1 }] },
        '60%': { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] },
        '72%': { transform: [{ translateY: 0 }, { scaleX: 1.2 }, { scaleY: 0.78 }] },
        '86%': { transform: [{ translateY: -10 }, { scaleX: 0.95 }, { scaleY: 1.06 }] },
        '100%': { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] },
      };
const pop = {
  '0%': { transform: [{ scale: 1.28 }] },
  '100%': { transform: [{ scale: 1 }] },
};
const bladeUp = { '0%': { transform: [{ rotate: '0deg' }] }, '100%': { transform: [{ rotate: '-20deg' }] } };
const bladeDown = { '0%': { transform: [{ rotate: '0deg' }] }, '100%': { transform: [{ rotate: '20deg' }] } };

function Scissors({ width }: { width: number }) {
  const slide = useMemo(
    () => ({
      '0%': { transform: [{ translateX: -44 }] },
      '100%': { transform: [{ translateX: width }] },
    }),
    [width],
  );
  const blade = {
    animationDuration: 160,
    animationIterationCount: 'infinite',
    animationDirection: 'alternate',
  } as const;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -22,
        left: 0,
        width: 44,
        height: 44,
        animationName: slide,
        animationDuration: 650,
        animationFillMode: 'both',
        animationTimingFunction: 'linear',
      }}
    >
      {[1, -1].map((side) => (
        <Animated.View
          key={side}
          style={[StyleSheet.absoluteFill, blade, { animationName: side > 0 ? bladeUp : bladeDown }]}
        >
          <Svg width={44} height={44} viewBox="-22 -22 44 44">
            <Path
              d={`M-7 ${3 * side}L20 ${-side}`}
              stroke={colors.ink}
              strokeWidth={3.5}
              strokeLinecap="round"
            />
            <SvgCircle
              cx={-13}
              cy={8 * side}
              r={6}
              fill={colors.pink}
              stroke={colors.ink}
              strokeWidth={3.5}
            />
          </Svg>
        </Animated.View>
      ))}
    </Animated.View>
  );
}

export default function MapScreen({ editing, tour, slide, onSaved, onCancel, onClosed }: Props) {
  const mapRef = useRef<MapView>(null);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { after, reduced } = useSequence();
  // enter → open → cut (makas) → split (ikiye ayrılır) → fly (parçalar uçar); geri tuşunda leave
  const [phase, setPhase] = useState<'enter' | 'open' | 'cut' | 'split' | 'fly' | 'leave'>('enter');
  const inTour = tour !== undefined;
  const shownFirst = editing ?? (inTour ? SAMPLE : null);
  const [point, setPoint] = useState<LatLng | null>(
    shownFirst && { latitude: shownFirst.latitude, longitude: shownFirst.longitude },
  );
  const [pinKey, setPinKey] = useState(0);
  const [pinMoving, setPinMoving] = useState(true);
  const [radius, setRadius] = useState(shownFirst?.radius ?? 200);
  const [name, setName] = useState(shownFirst?.name ?? '');
  const [query, setQuery] = useState('');
  const foundName = useRef<string | null>(null);
  /** Sonuçların uzaklığı için kullanıcının yeri. */
  const [here, setHere] = useState<LatLng | null>(null);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [naming, setNaming] = useState(false);
  /** Haritanın çizdiği yarıçap. Kaydırıcı sürüklenirken `radius` ilerler, bu bekler. */
  const [drawn, setDrawn] = useState(radius);
  /** Sürüklerken değişmez: geri beslenen değer parmağın altındaki tutamacı titretir. */
  const [sliderValue, setSliderValue] = useState(radius);
  const [presetTaps, setPresetTaps] = useState(0);
  const [sliding, setSliding] = useState(false);
  const following = useRef(false);
  const live = useLiveCircle(mapRef);
  const circle = useSpringNumber(drawn, reduced || sliding || usesLiveCircle);

  /** Biletin yukarıda, ekranın dışında kalan kısmı (0-1). */
  const paper = useSharedValue(1);
  const started = useRef(false);
  /** Harita kurulurken telefon bir an takılır; iniş, harita hazır olunca başlar. */
  const start = useCallback(() => {
    if (started.current) return;
    started.current = true;
    paper.value = reduced ? 0 : slideDown();
    slide.value = reduced ? 0 : slideDown();
  }, [paper, slide, reduced]);
  const returnList = () => {
    slide.value = reduced ? 1 : slideUp();
  };
  useEffect(() => {
    const id = setTimeout(start, MAP_WAIT_MS);
    return () => clearTimeout(id);
  }, [start]);

  useEffect(() => {
    const id = requestAnimationFrame(() => setPhase((p) => (p === 'enter' ? 'open' : p)));
    return () => cancelAnimationFrame(id);
  }, []);

  // Pin hareketi bitince işaretin sürekli yeniden çizilmesini durdur (Android'de pahalı).
  useEffect(() => {
    const id = setTimeout(() => setPinMoving(false), pinKey === 0 ? OPEN_MS + 900 : 900);
    return () => clearTimeout(id);
  }, [pinKey]);

  // Düzenlemiyorsak haritayı kullanıcının konumuna getir.
  useEffect(() => {
    if (editing || inTour) return;
    const opened = new Promise((resolve) => setTimeout(resolve, OPEN_MS));
    (async () => {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) return;
      const pos =
        (await Location.getLastKnownPositionAsync()) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      setHere(pos.coords);
      // İniş sürerken harita da kayarsa takılır.
      await opened;
      mapRef.current?.animateToRegion(
        {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          latitudeDelta: 0.03,
          longitudeDelta: 0.03,
        },
        500,
      );
    })().catch(() => {});
  }, [editing, inTour]);

  /** `settle`: harita da hareket ediyorsa çember, hareket bitince büyür. */
  const placePin = (coord: LatLng, settle = 0) => {
    if (!usesLiveCircle) circle.restart();
    else if (!reduced) {
      after(settle, async () => {
        if (await live.start(coord, 0)) live.springTo(radius, 250, () => live.finish());
      });
    }
    setPoint(coord);
    setPinMoving(true);
    setPinKey((k) => k + 1);
  };

  const suggestName = (coord: LatLng) => {
    if (name) return;
    Location.reverseGeocodeAsync(coord)
      .then(([addr]) => {
        if (!addr) return;
        const label = [addr.street ?? addr.name, addr.district].filter(Boolean).join(', ');
        if (label) setName((prev) => prev || label);
      })
      .catch(() => {});
  };

  const onMapPress = (e: { nativeEvent: { coordinate: LatLng } }) => {
    Keyboard.dismiss();
    clearTimeout(typingTimer.current);
    closeResults();
    placePin(e.nativeEvent.coordinate);
    suggestName(e.nativeEvent.coordinate);
  };

  /** Çemberin tamamı görünecek kadar yakınlaş. */
  const fitCircle = useCallback((coord: LatLng, r: number) => {
    const delta = Math.max((r * 2 * 1.8) / 111320, 0.004);
    mapRef.current?.animateToRegion({ ...coord, latitudeDelta: delta, longitudeDelta: delta }, 500);
  }, []);

  const onSlideStart = async () => {
    if (!point) return;
    setSliding(true);
    following.current = usesLiveCircle && (await live.start(point, radius));
  };

  const onSlide = (r: number) => {
    live.meters.value = r;
    setRadius(roundRadius(r));
    if (!following.current) setDrawn(r);
  };

  const onSlideEnd = (r: number) => {
    const next = roundRadius(r);
    following.current = false;
    live.meters.value = next;
    setSliding(false);
    setRadius(next);
    setSliderValue(next);
    setDrawn(next);
    const center = point;
    if (!center) return;
    if (usesLiveCircle) live.finish(() => fitCircle(center, next));
    else fitCircle(center, next);
  };

  const choosePreset = async (center: LatLng, next: number) => {
    const from = radius;
    setRadius(next);
    setSliderValue(next);
    setPresetTaps((n) => n + 1);
    if (usesLiveCircle && !reduced && (await live.start(center, from))) {
      live.springTo(next, 0, () => {
        setDrawn(next);
        live.finish(() => fitCircle(center, next));
      });
      return;
    }
    setDrawn(next);
    fitCircle(center, next);
  };

  /** Yazarken gelen öneriler. null: liste kapalı. */
  const [places, setPlaces] = useState<Place[] | null>(null);
  /** Haritanın o an baktığı yer: yakındaki sonuçlar öne çıkar. */
  const center = useRef<LatLng>(point ?? ISTANBUL);
  const lookup = useRef<AbortController | null>(null);

  const closeResults = () => {
    lookup.current?.abort();
    setSearching(false);
    setPlaces(null);
  };

  /** `typing`: yazarken sonuç çıkmazsa ya da bağlantı yoksa kullanıcı uyarılmaz. */
  const findPlaces = useCallback(async (text: string, typing: boolean) => {
    lookup.current?.abort();
    const request = new AbortController();
    lookup.current = request;
    setSearching(true);
    try {
      const found = await (typing ? searchPlaces : searchEverywhere)(text, center.current, request.signal);
      if (request.signal.aborted) return;
      setPlaces(found);
    } catch {
      if (request.signal.aborted) return;
      setPlaces(null);
      if (!typing) Alert.alert('Arama başarısız', 'İnternet bağlantını kontrol edip tekrar dene.');
    } finally {
      if (lookup.current === request) setSearching(false);
    }
  }, []);

  useEffect(() => () => lookup.current?.abort(), []);

  const typingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onType = (text: string) => {
    setQuery(text);
    clearTimeout(typingTimer.current);
    if (text.trim().length < MIN_QUERY) {
      closeResults();
      return;
    }
    typingTimer.current = setTimeout(() => findPlaces(text.trim(), true), TYPING_PAUSE_MS);
  };
  useEffect(() => () => clearTimeout(typingTimer.current), []);

  const search = () => {
    if (!query.trim()) return;
    clearTimeout(typingTimer.current);
    Keyboard.dismiss();
    findPlaces(query.trim(), false);
  };

  const choosePlace = (place: Place) => {
    const coord = { latitude: place.latitude, longitude: place.longitude };
    Keyboard.dismiss();
    closeResults();
    setQuery(place.name);
    // Elle yazılan ad korunur, önceki aramadan gelen ad değişir.
    if (!name || name === foundName.current) setName(place.name);
    foundName.current = place.name;
    placePin(coord, 550);
    mapRef.current?.animateToRegion({ ...coord, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 500);
  };

  const cutTicket = (alarm: Alarm, done: () => void) => {
    setPhase('cut');
    after(620, () => setPhase('split'));
    after(900, () => setPhase('fly'));
    after(1200, () => {
      returnList();
      onSaved(alarm);
    });
    after(1500, () => {
      onClosed();
      done();
    });
  };

  const save = async () => {
    if (!point || saving) return;
    Keyboard.dismiss();
    setSaving(true);
    try {
      const perm = await requestLocationPermissions();
      if (perm === 'no-foreground') {
        warnMissing('location');
        setSaving(false);
        return;
      }
      await requestNotificationPermission();

      const alarm: Alarm = {
        ...editing,
        id: editing?.id ?? newId(),
        name: name.trim() || 'Hedef',
        latitude: point.latitude,
        longitude: point.longitude,
        radius: Math.round(radius),
        active: true,
        createdAt: editing?.createdAt ?? Date.now(),
      };
      await upsertAlarm(alarm);
      await syncTracking();

      cutTicket(alarm, () => {
        missingPermission()
          .then((missing) => missing && warnMissing(missing))
          .catch(() => {});
      });
    } catch (e) {
      Alert.alert('Kaydedilemedi', String(e));
      setSaving(false);
    }
  };

  const cancel = () => {
    if (saving || phase === 'leave') return;
    Keyboard.dismiss();
    setPhase('leave');
    started.current = true;
    paper.value = reduced ? 1 : slideUp();
    returnList();
    onCancel();
    after(480, onClosed);
  };

  // Ad adımında örnek ad silinip yerine yenisi yazılır.
  useEffect(() => {
    if (tour !== 'name') return;
    const frames = ['', ...Array.from(SAMPLE_NAME, (_, i) => SAMPLE_NAME.slice(0, i + 1))];
    const ids = frames.map((text, i) => setTimeout(() => setName(text), 1300 + i * 220));
    return () => {
      ids.forEach(clearTimeout);
      // Yazı bitmeden geçilirse ad yarım kalmasın.
      setName(SAMPLE_NAME);
    };
  }, [tour]);

  // Mesafe adımında örnek mesafe değişir, haritadaki daire de onunla büyüyüp küçülür.
  const distances = useRef([1000, 200, 500]);
  useEffect(() => {
    if (tour === null) cancel();
    if (tour !== 'distance' || !point) return;
    const id = setTimeout(() => {
      const [next, ...rest] = distances.current;
      distances.current = [...rest, next];
      choosePreset(point, next);
    }, 1300);
    return () => clearTimeout(id);
    // `radius` değişince sıradaki mesafeye geçer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour, radius]);

  const descend = useAnimatedStyle(() => ({ transform: [{ translateY: -height * paper.value }] }));
  const paperWidth = width - 32;
  const shown = phase !== 'enter' && phase !== 'leave' && phase !== 'fly';
  const apart = phase === 'split' || phase === 'fly';
  const pieceMotion = {
    transitionProperty: 'transform',
    transitionDuration: reduced ? 0 : phase === 'fly' ? 500 : 280,
    transitionTimingFunction: phase === 'fly' ? easeIn : springy,
  } as const;

  return (
    <View
      style={[StyleSheet.absoluteFill, { paddingTop: insets.top }]}
      pointerEvents={phase === 'open' ? 'auto' : 'none'}
      accessibilityViewIsModal
    >
      <Animated.View
        style={[
          styles.header,
          {
            opacity: shown ? 1 : 0,
            transform: [{ translateX: shown ? 0 : 40 }],
            transitionProperty: ['opacity', 'transform'],
            transitionDuration: reduced ? 0 : shown ? 400 : 160,
            transitionDelay: shown && !reduced ? 150 : 0,
            transitionTimingFunction: easeOut,
          },
        ]}
      >
        <Button onPress={cancel} accessibilityLabel="Geri" faceStyle={styles.back}>
          <Icon name="back" color={colors.white} />
        </Button>
        <Title style={styles.title} accessibilityRole="header">
          {editing ? 'Bileti değiştir' : 'Yeni bilet'}
        </Title>
      </Animated.View>

      <KeyboardAvoidingView
        style={styles.window}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        // Arama kutusu zaten yukarıda: ararken bilet klavyenin arkasında kalsın, harita küçülmesin.
        enabled={naming}
        keyboardVerticalOffset={insets.top + 54}
      >
        <Animated.View style={[styles.paper, { marginBottom: Math.max(insets.bottom, 12) + 4 }, descend]}>
          <Animated.View
            style={[
              styles.mapPiece,
              pieceMotion,
              {
                transform: [
                  { translateY: phase === 'fly' ? -height : apart ? -12 : 0 },
                  { rotate: phase === 'fly' ? '-10deg' : apart ? '-1.5deg' : '0deg' },
                ],
              },
            ]}
          >
            <MapView
              ref={mapRef}
              style={styles.flex}
              initialRegion={{
                ...(point ?? ISTANBUL),
                latitudeDelta: inTour ? 0.016 : point ? 0.01 : 0.2,
                longitudeDelta: inTour ? 0.016 : point ? 0.01 : 0.2,
              }}
              onRegionChangeComplete={(region) => {
                center.current = region;
              }}
              onMapReady={() => requestAnimationFrame(start)}
              showsUserLocation
              showsMyLocationButton={false}
              onPress={onMapPress}
              onLongPress={onMapPress}
            >
              {point && usesLiveCircle && (
                <LiveCircle
                  center={point}
                  meters={live.meters}
                  scale={live.scale}
                  visible={live.phase !== 'idle'}
                />
              )}
              {point && live.phase !== 'live' && (
                <Circle
                  center={point}
                  radius={circle.value}
                  strokeColor={colors.ink}
                  fillColor={colors.pinFill}
                  strokeWidth={2.5}
                />
              )}
              {point && (
                <Marker
                  key={pinKey}
                  coordinate={point}
                  zIndex={1}
                  draggable
                  anchor={{ x: 0.5, y: 1 }}
                  centerOffset={{ x: 0, y: -PIN_HEIGHT / 2 }}
                  tracksViewChanges={pinMoving}
                  onDragEnd={(e) => {
                    setPoint(e.nativeEvent.coordinate);
                    suggestName(e.nativeEvent.coordinate);
                  }}
                >
                  <Animated.View
                    style={[
                      styles.pin,
                      !reduced && {
                        animationName: pinDrop,
                        animationDuration: 600,
                        animationDelay: pinKey === 0 ? OPEN_MS : 0,
                        animationFillMode: 'backwards',
                        animationTimingFunction: easeOut,
                      },
                    ]}
                  >
                    <Pin />
                  </Animated.View>
                </Marker>
              )}
            </MapView>
            <TourSpot step="map" />
            <View style={styles.searchBar}>
              <TourSpot step="search" />
              <TextInput
                style={styles.searchInput}
                placeholder="Nereye? (ör. Kadıköy İskelesi)"
                placeholderTextColor="#444B5E"
                accessibilityLabel="Adres ara"
                value={query}
                onChangeText={onType}
                onSubmitEditing={search}
                returnKeyType="search"
              />
              {searching ? (
                <ActivityIndicator color={colors.ink} style={styles.searchButton} />
              ) : (
                <Button onPress={search} accessibilityLabel="Ara" faceStyle={styles.searchButton}>
                  <Icon name="search" />
                </Button>
              )}
            </View>
            {places && (
              <Animated.View style={[styles.results, !reduced && RESULTS_IN]}>
                <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
                  {places.map((place, i) => (
                    <Pressable
                      key={place.id}
                      onPress={() => choosePlace(place)}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.result,
                        i > 0 && styles.resultLine,
                        pressed && { backgroundColor: colors.ticketLight },
                      ]}
                    >
                      <Title style={styles.resultName} numberOfLines={1}>
                        {place.name}
                      </Title>
                      <Mono numberOfLines={1}>
                        {[here && formatDistance(distanceMeters(here, place)), place.detail]
                          .filter(Boolean)
                          .join(' · ')}
                      </Mono>
                    </Pressable>
                  ))}
                  {places.length === 0 && (
                    <Mono style={styles.noResult}>Sonuç yok. Haritaya dokunarak da seçebilirsin.</Mono>
                  )}
                  <Mono style={styles.credit}>© OpenStreetMap</Mono>
                </ScrollView>
              </Animated.View>
            )}
          </Animated.View>

          <Animated.View
            style={[
              styles.stub,
              pieceMotion,
              {
                transform: [
                  { translateY: phase === 'fly' ? height * 0.6 : apart ? 8 : 0 },
                  { rotate: phase === 'fly' ? '14deg' : apart ? '2deg' : '0deg' },
                ],
              },
            ]}
          >
            <View style={styles.perforation}>
              <Perforation length={paperWidth} />
            </View>
            {!point ? (
              <View style={styles.hint}>
                <Title style={styles.hintTitle}>Nerede uyanacaksın?</Title>
                <Mono style={styles.label}>Haritada bir yere dokun ya da adres ara.</Mono>
              </View>
            ) : (
              <>
                <View>
                  <TourSpot step="name" />
                  <Mono style={styles.label}>Varış</Mono>
                  <TextInput
                    style={styles.nameInput}
                    placeholder="Alarm adı (ör. Ev)"
                    placeholderTextColor="#6B5A1E"
                    accessibilityLabel="Alarm adı"
                    value={name}
                    onChangeText={setName}
                    onFocus={() => setNaming(true)}
                    onBlur={() => setNaming(false)}
                    returnKeyType="done"
                    maxFontSizeMultiplier={1.25}
                  />
                </View>
                <View style={styles.distance}>
                  <TourSpot step="distance" />
                  <View style={styles.row}>
                    <Mono style={styles.label}>Alarm çalma mesafesi</Mono>
                    <Animated.View
                      key={presetTaps}
                      style={
                        !reduced &&
                        presetTaps > 0 && {
                          transformOrigin: 'right center',
                          animationName: pop,
                          animationDuration: 350,
                          animationTimingFunction: springy,
                        }
                      }
                    >
                      <Title style={styles.radiusValue}>{formatDistance(radius)}</Title>
                    </Animated.View>
                  </View>
                  <Slider
                    style={styles.slider}
                    accessibilityLabel="Alarm çalma mesafesi"
                    minimumValue={MIN_RADIUS}
                    maximumValue={MAX_RADIUS}
                    step={1}
                    value={sliderValue}
                    onSlidingStart={onSlideStart}
                    onValueChange={onSlide}
                    onSlidingComplete={onSlideEnd}
                    minimumTrackTintColor={colors.ink}
                    maximumTrackTintColor={colors.ticketTrack}
                    thumbTintColor={colors.pin}
                  />
                  <View style={styles.presets}>
                    {PRESETS.map((p) => {
                      const selected = Math.round(radius) === p;
                      return (
                        <Button
                          key={p}
                          style={styles.flex}
                          faceStyle={[styles.chip, selected && styles.chipActive]}
                          accessibilityState={{ selected }}
                          onPress={() => choosePreset(point, p)}
                        >
                          <Title style={[styles.chipText, selected && styles.chipTextActive]}>
                            {formatDistance(p)}
                          </Title>
                        </Button>
                      );
                    })}
                  </View>
                </View>
                <View>
                  <Button disabled={saving && phase === 'open'} onPress={save} faceStyle={styles.save}>
                    <Title style={styles.saveText}>
                      {saving && phase === 'open' ? 'Kaydediliyor…' : 'Bileti kes'}
                    </Title>
                  </Button>
                  <TourSpot step="save" />
                </View>
              </>
            )}
            {phase === 'cut' && !reduced && <Scissors width={paperWidth} />}
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.slot,
          {
            top: insets.top + 50,
            transform: [{ scaleX: shown ? 1 : 0.001 }],
            transitionProperty: 'transform',
            transitionDuration: reduced ? 0 : 350,
            transitionTimingFunction: easeOut,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { height: 54, flexDirection: 'row', alignItems: 'center', paddingLeft: 4 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.black, fontSize: 24, color: colors.white },
  slot: { position: 'absolute', left: 8, right: 8, height: 9, borderRadius: 5, backgroundColor: colors.slot },
  window: { flex: 1, overflow: 'hidden' },
  paper: { flex: 1, marginHorizontal: 16, marginTop: 1 },
  mapPiece: {
    flex: 1,
    minHeight: 120,
    overflow: 'hidden',
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    backgroundColor: '#FFF6D9',
  },
  pin: { width: PIN_WIDTH, height: PIN_HEIGHT, transformOrigin: 'center bottom' },
  searchBar: {
    position: 'absolute',
    top: 14,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
  },
  results: {
    position: 'absolute',
    top: 68,
    left: 12,
    right: 12,
    maxHeight: '75%',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  result: { minHeight: 56, justifyContent: 'center', gap: 3, paddingHorizontal: 14, paddingVertical: 8 },
  resultLine: { borderTopWidth: 1, borderTopColor: colors.ticketOff },
  resultName: { fontSize: 16 },
  noResult: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 6 },
  credit: { fontSize: 11, paddingHorizontal: 14, paddingVertical: 6, textAlign: 'right' },
  searchInput: {
    flex: 1,
    height: 44,
    paddingLeft: 14,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
  },
  searchButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stub: {
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    backgroundColor: colors.ticket,
    padding: 18,
    gap: 10,
  },
  perforation: { position: 'absolute', top: -1, left: 0 },
  hint: { gap: 6, paddingVertical: 14 },
  hintTitle: { fontFamily: fonts.black, fontSize: 26, letterSpacing: -0.5 },
  label: { fontSize: 14 },
  nameInput: {
    height: 44,
    padding: 0,
    fontFamily: fonts.black,
    fontSize: 28,
    letterSpacing: -0.6,
    color: colors.ink,
  },
  distance: { gap: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  radiusValue: { fontFamily: fonts.black, fontSize: 30, lineHeight: 36 },
  slider: { height: 40, marginHorizontal: Platform.OS === 'android' ? -12 : 0 },
  presets: { flexDirection: 'row', gap: 6 },
  chip: {
    height: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ticketLight,
  },
  chipActive: { backgroundColor: colors.ink },
  chipText: { fontSize: 15 },
  chipTextActive: { color: colors.ticket },
  save: {
    height: 58,
    marginTop: 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
  },
  saveText: { fontSize: 19, color: colors.white },
});
