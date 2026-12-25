// iPhone'da harita Apple Haritalar (react-native-maps), Android'de anahtarsız MapLibre.
// Her biri yalnızca kullanıldığı telefona derlenir. Bu yüzden MapLibre'nin Expo eklentisi de
// app.json'a yazılmaz: o eklenti iOS tarafında paketi arar.
module.exports = {
  dependencies: {
    '@maplibre/maplibre-react-native': { platforms: { ios: null } },
    'react-native-maps': { platforms: { android: null } },
  },
};
