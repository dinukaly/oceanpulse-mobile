# OceanPulse

[**Download the Android APK**](https://drive.google.com/file/d/1gGrP7heT86ADqFDHomRhCIA3ybCOMnyj/view?usp=sharing) · [API status](https://oceanpulse-api.onrender.com/api/v1/health/ready) · [Backend](https://github.com/dinukaly/oceanpulse-api) · [Coast Guard dashboard](https://ocean-pulse-coastguard-web.vercel.app)

OceanPulse helps Sri Lankan fishing crews plan a trip and stay in touch on the water. Check the weather near a harbour, compare wave forecasts offshore, and estimate how much fuel the outward leg will take.

| Home | Coastal weather | Sea & waves |
| :---: | :---: | :---: |
| <img src="docs/screenshots/homescreen.png" width="240" alt="Home with weather, wave height, route planning and crew shortcuts"> | <img src="docs/screenshots/weather.png" width="240" alt="Rain, wind speed, humidity and cloud cover in Aluthgama"> | <img src="docs/screenshots/marine_conditions.png" width="240" alt="Significant wave height and three upcoming hourly forecasts"> |

## Try it on Android

1. Open the [APK on Google Drive](https://drive.google.com/file/d/1gGrP7heT86ADqFDHomRhCIA3ybCOMnyj/view?usp=sharing) on your phone, download it and open the file to install.
2. Sign in or create an account and enter the six-digit code sent to your email.
3. Search for a coastal town under **Conditions**. Allow location access to check waves near your position.

The APK connects to the hosted API over the internet. You can use it without running a development server. The first request after a period of inactivity may take longer while the server wakes up.

## On the water

- **Conditions** pairs current OpenWeather observations with hourly significant wave heights from Open-Meteo Marine. Check the timestamps and forecast location before using the figures. A forecast alone cannot establish safe passage.
- **Route and fuel** measures the direct distance between two map points and estimates fuel from your boat’s consumption rate. Plan separately for navigable channels, the return leg, idling and reserve fuel.
- **Crew messages** lets you find another crew member, exchange private messages and see unread counts and read receipts.
- **Profile** keeps your contact details, preferred language and boat ID together.
- **SOS** asks you to confirm your position before submitting a record. You can check the receipt if the connection drops.

> **An SOS receipt confirms that OceanPulse stored the coordinates.** Authorized station users can review the record in the dashboard. OceanPulse does not automatically dispatch emergency responders. In an emergency, contact rescue services directly.

## How the apps connect

The [Node.js API](https://github.com/dinukaly/oceanpulse-api) runs on Render and stores accounts, messages and SOS records in MongoDB Atlas. The mobile app uses HTTPS for requests and WebSockets for live updates. The [Coast Guard dashboard](https://github.com/dinukaly/OceanPulse-Coastguard-Web) uses the same API with a separate station role.

The mobile client uses Expo, React Native, TypeScript, React Navigation and Redux Toolkit. Native builds store session tokens in Expo SecureStore.

## Run from source

Install Node.js and npm. For Android development, use a compatible Expo development build or install the Android SDK and JDK to build one locally.

```sh
git clone https://github.com/dinukaly/oceanpulse-mobile.git
cd oceanpulse-mobile
npm ci
```

Create `.env.local` in the project root. To connect to the hosted service, use

```dotenv
EXPO_PUBLIC_API_URL=https://oceanpulse-api.onrender.com/api/v1/
```

For isolated development, follow the [API setup](https://github.com/dinukaly/oceanpulse-api#getting-started) and use `http://10.0.2.2:3000/api/v1/` on an Android emulator. A phone needs a reachable LAN address. Keep the trailing `/api/v1/`.

Start Metro for an installed development client with `npx expo start --dev-client`. To compile and install locally, use `npx expo run:android --device`. For a browser preview, use `npm run web`. Route selection requires the native map.

## Android preview build

Configure the EAS `preview` environment with the HTTPS API URL above and `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`. Check that the Android map configuration reads that variable and restrict the key to your Android package and signing certificate. Values prefixed with `EXPO_PUBLIC_` are visible in the app.

```sh
eas build --platform android --profile preview
```

## Checks

```sh
npm run typecheck
node --test test/*.test.cjs
npx expo export --platform android
```

These check TypeScript, functional behavior and Android bundling. The [API integration suite](https://github.com/dinukaly/oceanpulse-api#tests) covers client requests against a running server and disposable database.
