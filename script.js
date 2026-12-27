(() => {
    'use strict';

    const API_BASE = 'https://aryan7004-traffic-risk-api.hf.space';
    const PREDICT_URL = `${API_BASE}/predict`;
    const BATCH_URL = `${API_BASE}/predict/batch`;
    const META_URL = `${API_BASE}/metadata`;
    const EXPLAIN_URL = `${API_BASE}/explain`;
    const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
    const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';

    const STORAGE_HISTORY = 'tri_history_v3';
    const STORAGE_COMPARE = 'tri_compare_v3';
    const STORAGE_THEME = 'tri_theme_v2';
    const STORAGE_UNIT = 'tri_unit_v2';
    const GAUGE_CIRCUMFERENCE = 2 * Math.PI * 76;
    const SWEEP_HOURS = [0, 3, 6, 9, 12, 15, 18, 21];
    const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    // Real schema counts extracted from model_columns.pkl (92 columns total)
    const FEATURE_GROUPS = [
        { name: 'Weather Conditions (one-hot)', count: 41 },
        { name: 'Wind Directions (one-hot)', count: 23 },
        { name: 'Road Infrastructure Flags', count: 14 },
        { name: 'Time & Spatial Coordinates', count: 7 },
        { name: 'Atmospheric Measurements', count: 5 },
        { name: 'Regional State Encoding', count: 2 }
    ];

    const DEFAULTS = {
        weather: 'Clear', tempF: 72, visibilityMi: 10, windMph: 5, humidity: 50,
        hour: 14, weekday: 4, month: 5,
        junction: false, signal: false, crossing: false, stop: false,
        pressure: 29.92, distance: 1.0, railway: false, roundabout: false, giveWay: false, station: false
    };

    const PRESETS = {
        clear_commute: { label: 'Clear Commute', weather: 'Clear', tempF: 72, visibilityMi: 10, windMph: 5, humidity: 48, hour: 14, weekday: 4, month: 5, junction: false, signal: false, crossing: false, stop: false },
        rush_rain: { label: 'Rush Hour Rain', weather: 'Rain', tempF: 52, visibilityMi: 2.5, windMph: 14, humidity: 88, hour: 18, weekday: 0, month: 10, junction: true, signal: true, crossing: true, stop: false },
        night_fog: { label: 'Dense Night Fog', weather: 'Fog', tempF: 39, visibilityMi: 0.2, windMph: 3, humidity: 96, hour: 2, weekday: 5, month: 11, junction: true, signal: false, crossing: false, stop: true },
        winter_snow: { label: 'Winter Blizzard', weather: 'Snow', tempF: 19, visibilityMi: 0.5, windMph: 26, humidity: 85, hour: 7, weekday: 3, month: 1, junction: true, signal: true, crossing: true, stop: true },
        thunderstorm: { label: 'Thunderstorm', weather: 'Thunderstorm', tempF: 64, visibilityMi: 1.2, windMph: 34, humidity: 93, hour: 20, weekday: 2, month: 7, junction: false, signal: false, crossing: false, stop: false }
    };

    const QUICK_ROUTES = {
        nyc_boston: { origin: 'New York', dest: 'Boston' },
        sf_sj: { origin: 'San Francisco', dest: 'San Jose' },
        chi_det: { origin: 'Chicago', dest: 'Detroit' }
    };

    const state = {
        unit: localStorage.getItem(STORAGE_UNIT) || 'imperial',
        theme: localStorage.getItem(STORAGE_THEME) || 'light',
        lastResult: null,
        lastPayload: null,
        lastScenario: null,
        history: loadJson(STORAGE_HISTORY, []),
        compare: loadJson(STORAGE_COMPARE, []),
        batchSupported: null,
        explainSupported: null,
        metadata: null,
        isBusy: false,
        sweepBusy: false,
        heatmapBusy: false,
        routeBusy: false,
        deferredPrompt: null,
        toastTimer: null,
        map: null,
        mapLayer: null,
        mapPins: []
    };

    const el = {};

    function cacheElements() {
        const ids = [
            'apiHealthBtn', 'healthDot', 'healthText', 'installPwaBtn',
            'unitImperial', 'unitMetric', 'themeToggle', 'themeIconSun', 'themeIconMoon',
            'infoModalBtn', 'infoModal', 'closeModalBtn',
            'cityInput', 'fetchCityWeatherBtn', 'geoWeatherBtn', 'liveWeatherStatus',
            'randomScenarioBtn', 'resetDefaultsBtn',
            'riskForm', 'weather', 'temp', 'tempRange', 'tempUnitLabel', 'tempError',
            'visibility', 'visibilityRange', 'visUnitLabel', 'visibilityError',
            'wind', 'windRange', 'windUnitLabel', 'windError',
            'humidity', 'humidityRange', 'humidityError',
            'hour', 'hourRange', 'hourError', 'timeContextBadge',
            'weekday', 'month', 'junction', 'signal', 'crossing', 'stop',
            'pressure', 'distance', 'railway', 'roundabout', 'giveWay', 'station',
            'analyzeBtn', 'btnSpinner', 'btnLabel', 'compareBtn', 'shareBtn',
            'resultCard', 'latencyTag', 'statusBadge', 'gaugeWrap', 'gaugeArc',
            'riskScore', 'scoreCaption', 'modelClassRow', 'modelClassText',
            'coldStartNotice', 'errorBox', 'errorMessage', 'retryBtn',
            'analysisText', 'driversBox', 'driversHeading', 'driversModeTag', 'driversList', 'driversFootnote',
            'advisoryBox', 'advisoryList',
            'originInput', 'destInput', 'analyzeRouteBtn', 'routeSpinner', 'routeBtnLabel', 'clearRouteBtn',
            'routeSummary', 'routeAvgVal', 'routeMaxVal', 'routeMinVal', 'routeDistVal',
            'routeMap', 'mapFallback', 'waypointEmpty', 'waypointList',
            'runSweepBtn', 'sweepSpinner', 'sweepBtnLabel', 'sweepSummary',
            'safestTimeVal', 'peakTimeVal', 'spreadVal', 'sweepChartContainer',
            'sweepEmpty', 'sweepChart', 'chartTooltip',
            'compareEmpty', 'compareList', 'clearCompareBtn',
            'runHeatmapBtn', 'heatmapSpinner', 'heatmapBtnLabel',
            'heatmapProgressWrap', 'heatmapProgressFill', 'heatmapProgressText',
            'heatmapSummary', 'heatmapBestVal', 'heatmapWorstVal', 'heatmapAvgVal',
            'heatmapWrap', 'heatmapEmpty', 'heatmapGrid', 'heatmapLegend', 'heatmapTooltip',
            'historyEmpty', 'historyTableWrap', 'historyBody',
            'copyJsonBtn', 'exportCsvBtn', 'clearHistoryBtn',
            'mcModelType', 'mcFeatureCount', 'mcApiVersion', 'mcLiveMetrics', 'fiIntro', 'fiBars',
            'toast'
        ];
        ids.forEach((id) => { el[id] = document.getElementById(id); });
    }

    // ---- Utilities ----
    function loadJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            const parsed = raw ? JSON.parse(raw) : fallback;
            return Array.isArray(parsed) ? parsed : fallback;
        } catch { return fallback; }
    }
    function saveJson(key, val) {
        try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* ignore */ }
    }
    function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
    function fToC(f) { return (f - 32) * (5 / 9); }
    function cToF(c) { return (c * 9 / 5) + 32; }
    function miToKm(mi) { return mi * 1.60934; }
    function kmToMi(km) { return km / 1.60934; }
    function formatVis(mi) { return state.unit === 'metric' ? `${miToKm(mi).toFixed(1)} km` : `${Number(mi).toFixed(1)} mi`; }
    function formatWind(mph) { return state.unit === 'metric' ? `${Math.round(miToKm(mph))} km/h` : `${Math.round(mph)} mph`; }
    function formatTemp(f) { return state.unit === 'metric' ? `${Math.round(fToC(f))}°C` : `${Math.round(f)}°F`; }

    function formatHour(hour) {
        const h = ((Math.round(hour) % 24) + 24) % 24;
        const suffix = h >= 12 ? 'PM' : 'AM';
        return `${h % 12 === 0 ? 12 : h % 12}:00 ${suffix}`;
    }
    function getDayPeriod(hour) {
        if (hour >= 5 && hour < 7) return 'Dawn';
        if (hour >= 7 && hour < 10) return 'AM Rush';
        if (hour >= 10 && hour < 16) return 'Daytime';
        if (hour >= 16 && hour < 19) return 'PM Rush';
        if (hour >= 19 && hour < 21) return 'Dusk';
        return 'Night';
    }
    function mapWmoToWeather(code) {
        if (code === 0) return 'Clear';
        if (code === 1) return 'Fair';
        if (code === 2) return 'Partly Cloudy';
        if (code === 3) return 'Overcast';
        if (code === 45 || code === 48) return 'Fog';
        if ([51, 53, 55].includes(code)) return 'Drizzle';
        if ([56, 57, 66, 67].includes(code)) return 'Light Freezing Rain';
        if (code === 61 || code === 80) return 'Light Rain';
        if (code === 63 || code === 81) return 'Rain';
        if (code === 65 || code === 82) return 'Heavy Rain';
        if ([71, 77, 85].includes(code)) return 'Light Snow';
        if ([73, 75, 86].includes(code)) return 'Snow';
        if ([95].includes(code)) return 'Thunderstorm';
        if ([96, 99].includes(code)) return 'Hail';
        return 'Cloudy';
    }
    function showToast(msg) {
        el.toast.textContent = msg;
        el.toast.hidden = false;
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => { el.toast.hidden = true; }, 3000);
    }
    function getRiskTier(score, severityClass) {
        if (score >= 70) return { label: 'CRITICAL RISK', cls: 'status-critical', color: '#e11d48', textColor: '#fda4af', badgeBg: 'rgba(225,29,72,0.18)', badgeText: '#e11d48' };
        if (score >= 50 || severityClass === 1) return { label: 'HIGH RISK', cls: 'status-high', color: '#f97316', textColor: '#fdba74', badgeBg: 'rgba(249,115,22,0.18)', badgeText: '#c2410c' };
        if (score >= 35) return { label: 'MODERATE WATCH', cls: 'status-warn', color: '#f59e0b', textColor: '#fde68a', badgeBg: 'rgba(245,158,11,0.2)', badgeText: '#b45309' };
        return { label: 'LOW RISK', cls: 'status-safe', color: '#10b981', textColor: '#6ee7b7', badgeBg: 'rgba(16,185,129,0.18)', badgeText: '#047857' };
    }
    function interpolateRiskColor(score, minVal, maxVal) {
        const ratio = clamp((score - minVal) / Math.max(8, maxVal - minVal), 0, 1);
        if (ratio < 0.35) return '#059669';
        if (ratio < 0.65) return '#d97706';
        if (ratio < 0.85) return '#ea580c';
        return '#e11d48';
    }
    function haversineMiles(a, b) {
        const toRad = (deg) => deg * (Math.PI / 180);
        const R = 3958.8;
        const dLat = toRad(b.lat - a.lat);
        const dLon = toRad(b.lon - a.lon);
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(h));
    }

    // ---- Theme & Units ----
    function applyTheme(theme) {
        state.theme = theme === 'dark' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', state.theme);
        localStorage.setItem(STORAGE_THEME, state.theme);
        const isDark = state.theme === 'dark';
        el.themeToggle.setAttribute('aria-pressed', String(isDark));
        el.themeIconSun.hidden = isDark;
        el.themeIconMoon.hidden = !isDark;
    }

    function applyUnitLabels(convertValues = false) {
        const currentTemp = parseFloat(el.temp.value);
        const currentVis = parseFloat(el.visibility.value);
        const currentWind = parseFloat(el.wind.value);
        const isMetric = state.unit === 'metric';

        el.unitImperial.classList.toggle('active', !isMetric);
        el.unitImperial.setAttribute('aria-pressed', String(!isMetric));
        el.unitMetric.classList.toggle('active', isMetric);
        el.unitMetric.setAttribute('aria-pressed', String(isMetric));

        el.tempUnitLabel.textContent = isMetric ? '°C' : '°F';
        el.visUnitLabel.textContent = isMetric ? 'km' : 'mi';
        el.windUnitLabel.textContent = isMetric ? 'km/h' : 'mph';

        if (isMetric) {
            el.temp.min = '-50'; el.temp.max = '60'; el.tempRange.min = '-30'; el.tempRange.max = '50';
            el.visibility.max = '80'; el.visibilityRange.max = '24';
            el.wind.max = '240'; el.windRange.max = '100';
            if (convertValues) {
                if (Number.isFinite(currentTemp)) el.temp.value = Math.round(fToC(currentTemp));
                if (Number.isFinite(currentVis)) el.visibility.value = miToKm(currentVis).toFixed(1);
                if (Number.isFinite(currentWind)) el.wind.value = miToKm(currentWind).toFixed(1);
            }
        } else {
            el.temp.min = '-60'; el.temp.max = '140'; el.tempRange.min = '-20'; el.tempRange.max = '120';
            el.visibility.max = '50'; el.visibilityRange.max = '15';
            el.wind.max = '150'; el.windRange.max = '60';
            if (convertValues) {
                if (Number.isFinite(currentTemp)) el.temp.value = Math.round(cToF(currentTemp));
                if (Number.isFinite(currentVis)) el.visibility.value = kmToMi(currentVis).toFixed(1);
                if (Number.isFinite(currentWind)) el.wind.value = kmToMi(currentWind).toFixed(1);
            }
        }
        syncRangeToInput(el.temp, el.tempRange);
        syncRangeToInput(el.visibility, el.visibilityRange);
        syncRangeToInput(el.wind, el.windRange);
        localStorage.setItem(STORAGE_UNIT, state.unit);
    }

    function syncRangeToInput(numInput, rangeInput) {
        const val = parseFloat(numInput.value);
        if (Number.isFinite(val)) {
            rangeInput.value = String(clamp(val, parseFloat(rangeInput.min), parseFloat(rangeInput.max)));
        }
    }

    function updateTimeContext() {
        const h = parseInt(el.hour.value, 10);
        el.timeContextBadge.textContent = (Number.isFinite(h) && h >= 0 && h <= 23)
            ? `${formatHour(h)} · ${getDayPeriod(h)}`
            : 'Invalid hour';
    }

    // ---- Form Read / Write / Validate ----
    function readCanonicalScenario() {
        const isMetric = state.unit === 'metric';
        const rawTemp = parseFloat(el.temp.value);
        const rawVis = parseFloat(el.visibility.value);
        const rawWind = parseFloat(el.wind.value);
        return {
            weather: el.weather.value,
            tempF: isMetric ? Number(cToF(rawTemp).toFixed(1)) : rawTemp,
            visibilityMi: isMetric ? Number(kmToMi(rawVis).toFixed(2)) : rawVis,
            windMph: isMetric ? Number(kmToMi(rawWind).toFixed(1)) : rawWind,
            humidity: parseFloat(el.humidity.value),
            hour: parseInt(el.hour.value, 10),
            weekday: parseInt(el.weekday.value, 10),
            month: parseInt(el.month.value, 10),
            junction: el.junction.checked,
            signal: el.signal.checked,
            crossing: el.crossing.checked,
            stop: el.stop.checked,
            pressure: parseFloat(el.pressure.value) || 29.92,
            distance: parseFloat(el.distance.value) || 1.0,
            railway: el.railway.checked,
            roundabout: el.roundabout.checked,
            giveWay: el.giveWay.checked,
            station: el.station.checked
        };
    }

    function toApiPayload(s) {
        return {
            Hour: s.hour, Weekday: s.weekday, Month: s.month,
            Temperature: s.tempF, Visibility: s.visibilityMi, Wind_Speed: s.windMph, Humidity: s.humidity,
            Junction: s.junction ? 1 : 0, Traffic_Signal: s.signal ? 1 : 0, Crossing: s.crossing ? 1 : 0, Stop: s.stop ? 1 : 0,
            Weather: s.weather,
            Sunrise_Sunset_Night: (s.hour < 6 || s.hour >= 19) ? 1 : 0,
            Pressure: s.pressure, Distance: s.distance,
            Railway: s.railway ? 1 : 0, Roundabout: s.roundabout ? 1 : 0,
            Give_Way: s.giveWay ? 1 : 0, Station: s.station ? 1 : 0
        };
    }

    function applyScenario(s) {
        const isMetric = state.unit === 'metric';
        if (s.weather) {
            const exists = Array.from(el.weather.options).some((opt) => opt.value === s.weather);
            el.weather.value = exists ? s.weather : 'Clear';
        }
        el.temp.value = isMetric ? Math.round(fToC(s.tempF)) : Math.round(s.tempF);
        el.visibility.value = isMetric ? miToKm(s.visibilityMi).toFixed(1) : Number(s.visibilityMi).toFixed(1);
        el.wind.value = isMetric ? miToKm(s.windMph).toFixed(1) : Number(s.windMph).toFixed(1);
        el.humidity.value = Math.round(s.humidity);
        el.hour.value = s.hour;
        el.weekday.value = String(s.weekday);
        el.month.value = String(s.month);
        el.junction.checked = Boolean(s.junction);
        el.signal.checked = Boolean(s.signal);
        el.crossing.checked = Boolean(s.crossing);
        el.stop.checked = Boolean(s.stop);
        if (s.pressure !== undefined) el.pressure.value = Number(s.pressure).toFixed(2);
        if (s.distance !== undefined) el.distance.value = s.distance;
        if (s.railway !== undefined) el.railway.checked = Boolean(s.railway);
        if (s.roundabout !== undefined) el.roundabout.checked = Boolean(s.roundabout);
        if (s.giveWay !== undefined) el.giveWay.checked = Boolean(s.giveWay);
        if (s.station !== undefined) el.station.checked = Boolean(s.station);

        syncRangeToInput(el.temp, el.tempRange);
        syncRangeToInput(el.visibility, el.visibilityRange);
        syncRangeToInput(el.wind, el.windRange);
        syncRangeToInput(el.humidity, el.humidityRange);
        syncRangeToInput(el.hour, el.hourRange);
        updateTimeContext();
        clearValidationErrors();
    }

    function setFieldError(inp, err, msg) {
        if (msg) {
            inp.setAttribute('aria-invalid', 'true');
            err.textContent = msg;
            err.classList.add('visible');
            return false;
        }
        inp.removeAttribute('aria-invalid');
        err.textContent = '';
        err.classList.remove('visible');
        return true;
    }

    function clearValidationErrors() {
        [[el.temp, el.tempError], [el.visibility, el.visibilityError], [el.wind, el.windError], [el.humidity, el.humidityError], [el.hour, el.hourError]]
            .forEach(([i, e]) => setFieldError(i, e, ''));
    }

    function validateForm() {
        let valid = true;
        const tMin = parseFloat(el.temp.min); const tMax = parseFloat(el.temp.max); const tVal = parseFloat(el.temp.value);
        valid = setFieldError(el.temp, el.tempError, (!Number.isFinite(tVal) || tVal < tMin || tVal > tMax) ? `Enter a value between ${tMin} and ${tMax}.` : '') && valid;
        const vMax = parseFloat(el.visibility.max); const vVal = parseFloat(el.visibility.value);
        valid = setFieldError(el.visibility, el.visibilityError, (!Number.isFinite(vVal) || vVal < 0 || vVal > vMax) ? `Enter a value between 0 and ${vMax}.` : '') && valid;
        const wMax = parseFloat(el.wind.max); const wVal = parseFloat(el.wind.value);
        valid = setFieldError(el.wind, el.windError, (!Number.isFinite(wVal) || wVal < 0 || wVal > wMax) ? `Enter a value between 0 and ${wMax}.` : '') && valid;
        const hVal = parseFloat(el.humidity.value);
        valid = setFieldError(el.humidity, el.humidityError, (!Number.isFinite(hVal) || hVal < 0 || hVal > 100) ? 'Enter humidity between 0 and 100%.' : '') && valid;
        const hrRaw = el.hour.value.trim(); const hrVal = Number(hrRaw);
        valid = setFieldError(el.hour, el.hourError, (hrRaw === '' || !Number.isInteger(hrVal) || hrVal < 0 || hrVal > 23) ? 'Enter a whole hour from 0 to 23.' : '') && valid;
        return valid;
    }

    // ---- Open-Meteo Live Weather ----
    async function geocodeCity(query) {
        const res = await fetch(`${GEOCODE_URL}?name=${encodeURIComponent(query.trim())}&count=1&language=en&format=json`);
        if (!res.ok) throw new Error('City lookup failed.');
        const data = await res.json();
        if (!data.results || data.results.length === 0) throw new Error(`City not found: "${query}".`);
        const r = data.results[0];
        return {
            lat: r.latitude,
            lon: r.longitude,
            label: [r.name, r.country_code].filter(Boolean).join(', ')
        };
    }

    async function fetchLiveWeatherAt(lat, lon) {
        const params = new URLSearchParams({
            latitude: String(lat),
            longitude: String(lon),
            current: 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,surface_pressure,visibility',
            temperature_unit: 'fahrenheit',
            wind_speed_unit: 'mph',
            timezone: 'auto'
        });
        const res = await fetch(`${WEATHER_URL}?${params.toString()}`);
        if (!res.ok) throw new Error('Weather service unavailable.');
        const data = await res.json();
        const cur = data.current || {};
        const localTimeStr = cur.time || '';
        const dtMatch = localTimeStr.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
        let hour = new Date().getHours();
        let weekday = (new Date().getDay() + 6) % 7;
        let month = new Date().getMonth() + 1;
        let clock = '';
        if (dtMatch) {
            const yr = Number(dtMatch[1]);
            month = Number(dtMatch[2]);
            const day = Number(dtMatch[3]);
            hour = Number(dtMatch[4]);
            clock = `${dtMatch[4]}:${dtMatch[5]}`;
            weekday = (new Date(yr, month - 1, day).getDay() + 6) % 7;
        }
        const visMeters = typeof cur.visibility === 'number' ? cur.visibility : 16093;
        const visMi = clamp(Number((visMeters / 1609.34).toFixed(1)), 0.1, 25);
        const pressureInHg = typeof cur.surface_pressure === 'number' ? clamp(Number((cur.surface_pressure * 0.02953).toFixed(2)), 25, 32) : 29.92;
        return {
            weather: mapWmoToWeather(Number(cur.weather_code ?? 0)),
            tempF: clamp(Number(cur.temperature_2m ?? 72), -60, 140),
            visibilityMi: visMi,
            windMph: clamp(Number(cur.wind_speed_10m ?? 5), 0, 150),
            humidity: clamp(Math.round(Number(cur.relative_humidity_2m ?? 50)), 0, 100),
            pressure: pressureInHg,
            hour, weekday, month, clock
        };
    }

    async function handleCityWeather() {
        const q = el.cityInput.value.trim();
        if (!q) { showToast('Enter a city name first.'); el.cityInput.focus(); return; }
        el.fetchCityWeatherBtn.disabled = true;
        el.liveWeatherStatus.textContent = `Looking up ${q}...`;
        try {
            const loc = await geocodeCity(q);
            const wx = await fetchLiveWeatherAt(loc.lat, loc.lon);
            applyScenario({ ...readCanonicalScenario(), ...wx });
            el.liveWeatherStatus.textContent = `Live · ${loc.label} (${wx.weather}, ${formatTemp(wx.tempF)}${wx.clock ? `, ${wx.clock}` : ''})`;
            showToast(`Loaded live weather for ${loc.label}.`);
            analyzeRisk();
        } catch (err) {
            el.liveWeatherStatus.textContent = err.message || 'Could not load live weather.';
            showToast(err.message || 'Weather fetch failed.');
        } finally {
            el.fetchCityWeatherBtn.disabled = false;
        }
    }

    function handleGeoWeather() {
        if (!navigator.geolocation) {
            showToast('Geolocation is not supported in this browser.');
            return;
        }
        el.geoWeatherBtn.disabled = true;
        el.liveWeatherStatus.textContent = 'Requesting your location...';
        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                try {
                    const lat = pos.coords.latitude;
                    const lon = pos.coords.longitude;
                    const wx = await fetchLiveWeatherAt(lat, lon);
                    applyScenario({ ...readCanonicalScenario(), ...wx });
                    el.liveWeatherStatus.textContent = `Live · GPS (${lat.toFixed(2)}, ${lon.toFixed(2)}) · ${wx.weather}, ${formatTemp(wx.tempF)}`;
                    showToast('Loaded live weather for your location.');
                    analyzeRisk();
                } catch (err) {
                    el.liveWeatherStatus.textContent = err.message || 'Weather lookup failed.';
                    showToast('Could not fetch local weather.');
                } finally {
                    el.geoWeatherBtn.disabled = false;
                }
            },
            () => {
                el.liveWeatherStatus.textContent = 'Location access denied — search a city instead.';
                el.geoWeatherBtn.disabled = false;
            },
            { timeout: 10000 }
        );
    }

    // ---- API Health & Metadata ----
    async function checkApiHealth() {
        el.healthDot.className = 'health-dot checking';
        el.healthText.textContent = 'Checking API...';
        const start = performance.now();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        try {
            const res = await fetch(`${API_BASE}/`, { method: 'GET', signal: controller.signal });
            const ms = Math.round(performance.now() - start);
            if (res.ok) {
                el.healthDot.className = 'health-dot online';
                el.healthText.textContent = `API Online · ${ms} ms`;
            } else {
                el.healthDot.className = 'health-dot offline';
                el.healthText.textContent = `API HTTP ${res.status}`;
            }
        } catch {
            el.healthDot.className = 'health-dot offline';
            el.healthText.textContent = 'API Sleeping / Retry';
        } finally { clearTimeout(timer); }
    }

    async function fetchMetadataOnce() {
        try {
            const res = await fetch(META_URL, { method: 'GET' });
            if (!res.ok) { renderFeatureImportanceBars(null); return; }
            const meta = await res.json();
            state.metadata = meta;
            el.mcModelType.textContent = meta.model_type || 'RandomForestClassifier';
            el.mcFeatureCount.textContent = String(meta.total_features || 92);
            el.mcApiVersion.textContent = `v${meta.version || '3.0'}`;

            if (meta.model_card && meta.model_card.metrics) {
                const m = meta.model_card.metrics;
                el.mcLiveMetrics.innerHTML = '';
                const p = document.createElement('p');
                p.innerHTML = `<strong>Verified Holdout Metrics (${escapeHtml(meta.model_card.selected_model || 'Selected Model')}):</strong>`;
                const grid = document.createElement('div');
                grid.className = 'mc-grid';
                grid.style.marginTop = '0.55rem';
                [['ROC-AUC', m.roc_auc], ['F1 Score', m.f1], ['Precision', m.precision], ['Recall', m.recall], ['Brier Score', m.brier_score], ['Holdout Rows', meta.model_card.holdout_rows]]
                    .forEach(([k, v]) => {
                        const tile = document.createElement('div');
                        tile.className = 'mc-tile';
                        const sp = document.createElement('span'); sp.textContent = k;
                        const st = document.createElement('strong'); st.textContent = String(v);
                        tile.append(sp, st); grid.appendChild(tile);
                    });
                el.mcLiveMetrics.append(p, grid);
            }
            renderFeatureImportanceBars(meta.feature_importances);
        } catch {
            renderFeatureImportanceBars(null);
        }
    }

    function escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    function renderFeatureImportanceBars(liveImportances) {
        el.fiBars.innerHTML = '';
        if (Array.isArray(liveImportances) && liveImportances.length > 0) {
            el.fiIntro.textContent = 'Live Gini feature importances streamed directly from the fitted Random Forest model via GET /metadata.';
            const top = liveImportances.slice(0, 12);
            const maxVal = Math.max(...top.map((i) => Number(i.importance) || 0.001));
            top.forEach((item) => {
                const pct = clamp(((Number(item.importance) || 0) / maxVal) * 100, 3, 100);
                const row = document.createElement('div'); row.className = 'fi-row';
                const lbl = document.createElement('div'); lbl.className = 'fi-label';
                const n = document.createElement('span'); n.textContent = item.feature;
                const v = document.createElement('span'); v.textContent = `${(Number(item.importance) * 100).toFixed(2)}%`;
                lbl.append(n, v);
                const track = document.createElement('div'); track.className = 'fi-track';
                const fill = document.createElement('div'); fill.className = 'fi-fill'; fill.style.width = `${pct}%`;
                track.appendChild(fill);
                row.append(lbl, track);
                el.fiBars.appendChild(row);
            });
            return;
        }
        const maxCount = Math.max(...FEATURE_GROUPS.map((g) => g.count));
        FEATURE_GROUPS.forEach((g) => {
            const pct = clamp((g.count / maxCount) * 100, 5, 100);
            const row = document.createElement('div'); row.className = 'fi-row';
            const lbl = document.createElement('div'); lbl.className = 'fi-label';
            const n = document.createElement('span'); n.textContent = g.name;
            const v = document.createElement('span'); v.textContent = `${g.count} cols`;
            lbl.append(n, v);
            const track = document.createElement('div'); track.className = 'fi-track';
            const fill = document.createElement('div'); fill.className = 'fi-fill'; fill.style.width = `${pct}%`;
            track.appendChild(fill);
            row.append(lbl, track);
            el.fiBars.appendChild(row);
        });
    }

    // ---- Analysis & Explainability ----
    function buildContextualAnalysis(s, score) {
        const signals = [];
        if (s.visibilityMi <= 1) signals.push(`severely reduced visibility (${formatVis(s.visibilityMi)})`);
        else if (s.visibilityMi <= 3) signals.push(`reduced visibility (${formatVis(s.visibilityMi)})`);
        if (['Fog', 'Snow', 'Heavy Rain', 'Thunderstorm', 'Light Freezing Rain', 'Hail', 'Smoke'].includes(s.weather)) {
            signals.push(`${s.weather.toLowerCase()} weather`);
        } else if (['Rain', 'Light Rain', 'Drizzle'].includes(s.weather)) {
            signals.push('wet pavement conditions');
        }
        if (s.tempF <= 32) signals.push('freezing temperatures (ice hazard)');
        if (s.windMph >= 25) signals.push(`strong crosswinds (${formatWind(s.windMph)})`);
        if (s.hour < 6 || s.hour >= 20) signals.push('low-light nighttime hours');
        else if ((s.hour >= 7 && s.hour <= 9) || (s.hour >= 16 && s.hour <= 19)) signals.push('peak commute traffic');
        const infra = [];
        if (s.junction) infra.push('junction');
        if (s.crossing) infra.push('pedestrian crossing');
        if (s.stop) infra.push('stop control');
        if (infra.length > 0) signals.push(infra.join(' & '));

        if (score >= 50) {
            const lead = signals.length ? `Elevated severity correlates with ${signals.slice(0, 3).join(', ')}.` : 'The model flags elevated severe-incident likelihood for this profile.';
            return `${lead} Exercise heightened caution and reduce speed before approaching conflict zones.`;
        }
        if (signals.length > 0) {
            return `Model estimates lower historical severity (${score.toFixed(1)}%), though active risk factors remain: ${signals.slice(0, 3).join(', ')}. Stay attentive.`;
        }
        return 'Conditions align closely with lower-severity historical incidents. Clear visibility and benign weather keep predicted severity risk contained.';
    }

    function computeDrivers(s) {
        const drivers = [];
        if (s.visibilityMi <= 1) drivers.push({ name: 'Visibility', tag: 'Severe Drop', level: 'high' });
        else if (s.visibilityMi <= 4) drivers.push({ name: 'Visibility', tag: 'Reduced', level: 'med' });
        else drivers.push({ name: 'Visibility', tag: 'Clear', level: 'low' });
        if (['Thunderstorm', 'Heavy Rain', 'Snow', 'Light Freezing Rain', 'Hail', 'Fog'].includes(s.weather)) {
            drivers.push({ name: 'Weather Surface', tag: s.weather, level: 'high' });
        } else if (['Rain', 'Light Rain', 'Drizzle', 'Light Snow', 'Smoke', 'Haze', 'Mist'].includes(s.weather)) {
            drivers.push({ name: 'Weather Surface', tag: s.weather, level: 'med' });
        } else {
            drivers.push({ name: 'Weather Surface', tag: s.weather, level: 'low' });
        }
        if (s.hour < 6 || s.hour >= 20) drivers.push({ name: 'Lighting & Hour', tag: 'Night', level: 'high' });
        else if ((s.hour >= 7 && s.hour <= 9) || (s.hour >= 16 && s.hour <= 19)) drivers.push({ name: 'Lighting & Hour', tag: 'Rush Hour', level: 'med' });
        else drivers.push({ name: 'Lighting & Hour', tag: 'Off-Peak Day', level: 'low' });
        const infraCount = (s.junction ? 1 : 0) + (s.crossing ? 1 : 0) + (s.stop ? 1 : 0) + (s.railway ? 1 : 0);
        if (infraCount >= 2 && !s.signal) drivers.push({ name: 'Road Complexity', tag: 'Unsignalized', level: 'high' });
        else if (infraCount >= 1) drivers.push({ name: 'Road Complexity', tag: `${infraCount} Conflict Zone${infraCount > 1 ? 's' : ''}`, level: 'med' });
        else drivers.push({ name: 'Road Complexity', tag: 'Open Segment', level: 'low' });
        if (s.windMph >= 25 || s.tempF <= 32) {
            drivers.push({ name: 'Secondary Hazard', tag: s.tempF <= 32 ? 'Freeze / Ice' : 'High Wind', level: 'high' });
        } else if (s.windMph >= 15 || s.humidity >= 88) {
            drivers.push({ name: 'Secondary Hazard', tag: s.windMph >= 15 ? 'Gusty Wind' : 'High Humidity', level: 'med' });
        }
        return drivers;
    }

    function buildAdvisories(s, score) {
        const tips = [];
        if (s.visibilityMi <= 2) tips.push('Switch to low-beam headlights (or fog lights) and extend following distance to 6+ seconds.');
        if (s.tempF <= 32) tips.push('Assume bridges, overpasses, and shaded lanes may hold black ice — avoid abrupt braking.');
        if (['Rain', 'Light Rain', 'Heavy Rain', 'Thunderstorm', 'Drizzle'].includes(s.weather)) tips.push('Watch for hydroplaning in wheel ruts and avoid standing water.');
        if (['Snow', 'Light Snow', 'Light Freezing Rain', 'Hail'].includes(s.weather)) tips.push('Reduce speed significantly and increase braking distance on packed snow or slush.');
        if (s.windMph >= 20) tips.push('Keep a firm two-handed grip when passing tall trucks or exiting sheltered cuts.');
        if (s.crossing || s.junction) tips.push('Scan early for turning vehicles and pedestrians — reduce speed before the intersection.');
        if (s.hour < 6 || s.hour >= 20) tips.push('Night glare cuts reaction time; stay alert for unlit hazards and lane drift.');
        if (tips.length === 0) {
            tips.push(score >= 50
                ? 'Maintain a 4-second following buffer and minimize cabin distractions despite clear skies.'
                : 'Standard defensive driving applies — maintain safe spacing and scan ahead.');
        }
        return tips.slice(0, 4);
    }

    function renderDriversList(drivers, isModelExplain = false) {
        el.driversList.innerHTML = '';
        el.driversHeading.textContent = isModelExplain ? 'Model Feature Impacts' : 'Condition Risk Drivers';
        el.driversModeTag.textContent = isModelExplain ? 'Live ML' : 'Heuristic';
        el.driversFootnote.textContent = isModelExplain
            ? 'Perturbation delta relative to neutral daytime Clear conditions (POST /explain).'
            : 'Contextual indicators based on submitted inputs. Redeploy api.py v3.0 for live model impacts.';
        drivers.forEach((d) => {
            const li = document.createElement('li'); li.className = 'driver-item';
            const name = document.createElement('span'); name.className = 'driver-name'; name.textContent = d.name;
            const pill = document.createElement('span'); pill.className = `driver-pill driver-${d.level}`; pill.textContent = d.tag;
            li.append(name, pill); el.driversList.appendChild(li);
        });
        el.driversBox.hidden = false;
    }

    async function tryFetchLocalExplain(payload) {
        if (state.explainSupported === false) return;
        try {
            const res = await fetch(EXPLAIN_URL, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
            });
            if (res.status === 404 || res.status === 405) { state.explainSupported = false; return; }
            if (!res.ok) return;
            state.explainSupported = true;
            const exp = await res.json();
            if (Array.isArray(exp.contributions) && exp.contributions.length > 0) {
                const mapped = exp.contributions.slice(0, 5).map((c) => {
                    const pts = Number(c.impact_pts);
                    return {
                        name: `${c.feature} (${c.value})`,
                        tag: `${pts >= 0 ? '+' : ''}${pts.toFixed(1)} pts`,
                        level: pts >= 2 ? 'high' : pts <= -1 ? 'low' : 'med'
                    };
                });
                renderDriversList(mapped, true);
            }
        } catch {
            state.explainSupported = false;
        }
    }

    function renderResult(data, scenario, elapsedMs) {
        const score = clamp(Number(data.risk_score), 0, 100);
        if (!Number.isFinite(score)) throw new Error('Invalid risk score returned from API.');
        const severityClass = Number(data.severity_class) === 1 ? 1 : 0;
        const tier = getRiskTier(score, severityClass);

        state.lastResult = { risk_score: score, severity_class: severityClass, latency_ms: elapsedMs };
        state.lastScenario = scenario;
        state.lastPayload = toApiPayload(scenario);
        el.compareBtn.disabled = false;
        el.copyJsonBtn.disabled = false;

        el.errorBox.hidden = true;
        el.coldStartNotice.hidden = true;
        el.latencyTag.textContent = `${elapsedMs} ms`;
        el.statusBadge.textContent = tier.label;
        el.statusBadge.className = `status-pill ${tier.cls}`;

        const offset = GAUGE_CIRCUMFERENCE * (1 - score / 100);
        el.gaugeArc.style.stroke = tier.color;
        el.gaugeArc.style.strokeDashoffset = String(offset);
        el.gaugeWrap.setAttribute('aria-label', `${Math.round(score)} percent predicted severe risk, status ${tier.label}`);

        el.riskScore.textContent = `${Math.round(score)}%`;
        el.riskScore.style.color = tier.textColor;

        const lit = Math.max(1, Math.min(5, Math.ceil((score / 100) * 5)));
        for (let i = 1; i <= 5; i += 1) {
            document.getElementById(`seg${i}`).style.background = i <= lit ? tier.color : 'rgba(255,255,255,0.1)';
        }

        el.modelClassRow.hidden = false;
        el.modelClassText.textContent = severityClass === 1 ? 'Class 1 (Severe)' : 'Class 0 (Minor)';
        el.analysisText.textContent = buildContextualAnalysis(scenario, score);

        renderDriversList(computeDrivers(scenario), false);
        tryFetchLocalExplain(state.lastPayload);

        el.advisoryList.innerHTML = '';
        buildAdvisories(scenario, score).forEach((tip) => {
            const li = document.createElement('li'); li.textContent = tip; el.advisoryList.appendChild(li);
        });
        el.advisoryBox.hidden = false;

        el.healthDot.className = 'health-dot online';
        el.healthText.textContent = `API Online · ${elapsedMs} ms`;
    }

    function renderError(message) {
        el.coldStartNotice.hidden = true;
        el.statusBadge.textContent = 'ANALYSIS ERROR';
        el.statusBadge.className = 'status-pill status-critical';
        el.riskScore.textContent = '—';
        el.riskScore.style.color = '#fda4af';
        el.gaugeArc.style.stroke = '#e11d48';
        el.gaugeArc.style.strokeDashoffset = String(GAUGE_CIRCUMFERENCE);
        for (let i = 1; i <= 5; i += 1) document.getElementById(`seg${i}`).style.background = 'rgba(255,255,255,0.1)';
        el.errorMessage.textContent = message;
        el.errorBox.hidden = false;
    }

    async function requestPrediction(payload, timeoutMs = 45000) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await fetch(PREDICT_URL, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload), signal: controller.signal
            });
            if (!response.ok) {
                let detail = `Server returned HTTP ${response.status}.`;
                try {
                    const errBody = await response.json();
                    if (typeof errBody.detail === 'string') detail = errBody.detail;
                    else if (Array.isArray(errBody.detail) && errBody.detail[0]?.msg) detail = `Validation error: ${errBody.detail[0].msg}`;
                } catch { /* ignore */ }
                throw new Error(detail);
            }
            const data = await response.json();
            if (typeof data.risk_score !== 'number' || !Number.isFinite(data.risk_score)) throw new Error('Malformed prediction payload received from backend.');
            return data;
        } finally { clearTimeout(timer); }
    }

    async function predictMany(payloads) {
        if (state.batchSupported !== false && payloads.length <= 24) {
            try {
                const res = await fetch(BATCH_URL, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ items: payloads })
                });
                if (res.ok) {
                    state.batchSupported = true;
                    const data = await res.json();
                    if (Array.isArray(data.predictions) && data.predictions.length === payloads.length) {
                        return data.predictions;
                    }
                } else if (res.status === 404 || res.status === 405) {
                    state.batchSupported = false;
                }
            } catch {
                state.batchSupported = false;
            }
        }
        return Promise.all(payloads.map((p) => requestPrediction(p, 45000)));
    }

    async function analyzeRisk(event) {
        if (event) event.preventDefault();
        if (state.isBusy) return;
        if (!validateForm()) { showToast('Please fix highlighted input values.'); return; }

        const scenario = readCanonicalScenario();
        const payload = toApiPayload(scenario);
        state.isBusy = true;
        el.analyzeBtn.disabled = true;
        el.btnSpinner.hidden = false;
        el.errorBox.hidden = true;
        el.coldStartNotice.hidden = true;

        const startedAt = performance.now();
        el.btnLabel.textContent = 'Analyzing...';
        const tickTimer = setInterval(() => {
            el.btnLabel.textContent = `Analyzing (${((performance.now() - startedAt) / 1000).toFixed(1)}s)...`;
            if (performance.now() - startedAt > 3000) el.coldStartNotice.hidden = false;
        }, 200);

        try {
            const data = await requestPrediction(payload);
            const elapsedMs = Math.round(performance.now() - startedAt);
            renderResult(data, scenario, elapsedMs);
            addHistoryEntry(scenario, data.risk_score, data.severity_class);
        } catch (err) {
            const msg = err.name === 'AbortError'
                ? 'Request timed out after 45s. The Hugging Face server may still be waking up — please retry.'
                : (err.message || 'Unable to reach the ML backend.');
            renderError(msg);
            el.healthDot.className = 'health-dot offline';
            el.healthText.textContent = 'API Unreachable';
        } finally {
            clearInterval(tickTimer);
            state.isBusy = false;
            el.analyzeBtn.disabled = false;
            el.btnSpinner.hidden = true;
            el.btnLabel.textContent = 'Analyze Risk';
        }
    }

    // ---- Route Risk Map (Leaflet + Open-Meteo) ----
    function initRouteMap() {
        if (typeof L === 'undefined') {
            el.mapFallback.hidden = false;
            return;
        }
        try {
            state.map = L.map('routeMap', { zoomControl: true, scrollWheelZoom: false }).setView([39.5, -98.35], 4);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '&copy; OpenStreetMap',
                maxZoom: 18
            }).addTo(state.map);
            state.mapLayer = L.layerGroup().addTo(state.map);

            state.map.on('click', (e) => {
                if (state.routeBusy) return;
                if (state.mapPins.length >= 2) {
                    state.mapPins = [];
                    state.mapLayer.clearLayers();
                }
                const pt = { lat: e.latlng.lat, lon: e.latlng.lng, label: state.mapPins.length === 0 ? 'Origin Pin' : 'Destination Pin' };
                state.mapPins.push(pt);
                L.circleMarker([pt.lat, pt.lon], { radius: 8, color: '#0f172a', weight: 2, fillColor: '#2563eb', fillOpacity: 0.9 }).addTo(state.mapLayer);
                if (state.mapPins.length === 1) {
                    el.originInput.value = `${pt.lat.toFixed(2)}, ${pt.lon.toFixed(2)}`;
                    showToast('Origin placed — click a second point for Destination.');
                } else {
                    el.destInput.value = `${pt.lat.toFixed(2)}, ${pt.lon.toFixed(2)}`;
                    runRouteAnalysis(state.mapPins[0], state.mapPins[1]);
                }
            });
        } catch {
            el.mapFallback.hidden = false;
        }
    }

    function parseLatLonInput(val) {
        const m = val.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
        if (!m) return null;
        return { lat: Number(m[1]), lon: Number(m[2]), label: `${Number(m[1]).toFixed(2)}, ${Number(m[2]).toFixed(2)}` };
    }

    async function handleAnalyzeRoute() {
        if (state.routeBusy) return;
        const oRaw = el.originInput.value.trim();
        const dRaw = el.destInput.value.trim();
        if (!oRaw || !dRaw) { showToast('Enter both Origin and Destination.'); return; }
        try {
            el.analyzeRouteBtn.disabled = true;
            el.routeSpinner.hidden = false;
            el.routeBtnLabel.textContent = 'Geocoding...';
            const origin = parseLatLonInput(oRaw) || await geocodeCity(oRaw);
            const dest = parseLatLonInput(dRaw) || await geocodeCity(dRaw);
            await runRouteAnalysis(origin, dest);
        } catch (err) {
            showToast(err.message || 'Route lookup failed.');
        } finally {
            el.analyzeRouteBtn.disabled = false;
            el.routeSpinner.hidden = true;
            el.routeBtnLabel.textContent = 'Analyze Route';
        }
    }

    async function runRouteAnalysis(origin, dest) {
        state.routeBusy = true;
        el.analyzeRouteBtn.disabled = true;
        el.routeSpinner.hidden = false;
        el.routeBtnLabel.textContent = 'Sampling 5 points...';

        try {
            const base = readCanonicalScenario();
            const count = 5;
            const coords = Array.from({ length: count }, (_, i) => {
                const t = i / (count - 1);
                return {
                    idx: i + 1,
                    lat: origin.lat + (dest.lat - origin.lat) * t,
                    lon: origin.lon + (dest.lon - origin.lon) * t,
                    label: i === 0 ? origin.label : (i === count - 1 ? dest.label : `Waypoint ${i}`)
                };
            });

            const weatherList = await Promise.all(coords.map((c) => fetchLiveWeatherAt(c.lat, c.lon)));
            const scenarios = weatherList.map((wx) => ({ ...base, ...wx }));
            const preds = await predictMany(scenarios.map(toApiPayload));

            const points = coords.map((c, i) => ({
                ...c,
                scenario: scenarios[i],
                score: Number(preds[i].risk_score),
                severityClass: Number(preds[i].severity_class)
            }));

            renderRouteResults(origin, dest, points);
            showToast('Route waypoint analysis complete.');
        } catch (err) {
            showToast(`Route analysis failed: ${err.message || 'Service unavailable.'}`);
        } finally {
            state.routeBusy = false;
            el.analyzeRouteBtn.disabled = false;
            el.routeSpinner.hidden = true;
            el.routeBtnLabel.textContent = 'Analyze Route';
        }
    }

    function renderRouteResults(origin, dest, points) {
        const scores = points.map((p) => p.score);
        const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
        const maxPt = points.reduce((a, b) => (a.score >= b.score ? a : b));
        const minPt = points.reduce((a, b) => (a.score <= b.score ? a : b));
        const distMi = haversineMiles(origin, dest);

        el.routeAvgVal.textContent = `${avg.toFixed(1)}%`;
        el.routeMaxVal.textContent = `${maxPt.label} (${Math.round(maxPt.score)}%)`;
        el.routeMinVal.textContent = `${minPt.label} (${Math.round(minPt.score)}%)`;
        el.routeDistVal.textContent = state.unit === 'metric' ? `${miToKm(distMi).toFixed(0)} km` : `${distMi.toFixed(0)} mi`;
        el.routeSummary.hidden = false;

        el.waypointEmpty.hidden = true;
        el.waypointList.hidden = false;
        el.waypointList.innerHTML = '';

        points.forEach((pt) => {
            const tier = getRiskTier(pt.score, pt.severityClass);
            const li = document.createElement('li'); li.className = 'waypoint-item';
            const top = document.createElement('div'); top.className = 'wp-top';
            const nm = document.createElement('span'); nm.textContent = `${pt.idx}. ${pt.label}`;
            const sc = document.createElement('span'); sc.className = 'wp-score'; sc.style.color = tier.color; sc.textContent = `${Math.round(pt.score)}%`;
            top.append(nm, sc);
            const meta = document.createElement('div'); meta.className = 'wp-meta';
            meta.textContent = `${pt.scenario.weather} · ${formatTemp(pt.scenario.tempF)} · Vis ${formatVis(pt.scenario.visibilityMi)} · ${tier.label}`;
            li.append(top, meta);
            li.addEventListener('click', () => {
                applyScenario(pt.scenario);
                window.scrollTo({ top: 0, behavior: 'smooth' });
                showToast(`Loaded conditions for ${pt.label}.`);
            });
            el.waypointList.appendChild(li);
        });

        if (state.map && state.mapLayer) {
            state.mapLayer.clearLayers();
            const latlngs = points.map((p) => [p.lat, p.lon]);
            L.polyline(latlngs, { color: '#2563eb', weight: 4, opacity: 0.78, dashArray: '8 6' }).addTo(state.mapLayer);
            points.forEach((pt) => {
                const tier = getRiskTier(pt.score, pt.severityClass);
                L.circleMarker([pt.lat, pt.lon], {
                    radius: 9, color: '#ffffff', weight: 2.5, fillColor: tier.color, fillOpacity: 0.95
                })
                    .bindPopup(`<strong>${escapeHtml(pt.label)}</strong><br/>Risk: ${pt.score.toFixed(1)}% (${tier.label})<br/>${escapeHtml(pt.scenario.weather)} · ${formatTemp(pt.scenario.tempF)}`)
                    .addTo(state.mapLayer);
            });
            state.map.fitBounds(L.latLngBounds(latlngs), { padding: [36, 36] });
        }
    }

    // ---- 24-Hour Risk Curve ----
    async function run24HourSweep() {
        if (state.sweepBusy) return;
        if (!validateForm()) { showToast('Fix input errors before running the 24-hour sweep.'); return; }
        const base = readCanonicalScenario();
        state.sweepBusy = true;
        el.runSweepBtn.disabled = true;
        el.sweepSpinner.hidden = false;
        el.sweepBtnLabel.textContent = 'Sweeping...';

        try {
            const payloads = SWEEP_HOURS.map((hour) => toApiPayload({ ...base, hour }));
            const preds = await predictMany(payloads);
            const points = SWEEP_HOURS.map((hour, i) => ({
                hour, score: Number(preds[i].risk_score), severityClass: Number(preds[i].severity_class)
            }));
            renderSweepChart(points);
            showToast('24-hour risk curve updated.');
        } catch (err) {
            showToast(`Sweep failed: ${err.message || 'Backend unavailable.'}`);
        } finally {
            state.sweepBusy = false;
            el.runSweepBtn.disabled = false;
            el.sweepSpinner.hidden = true;
            el.sweepBtnLabel.textContent = 'Run 24h Sweep';
        }
    }

    function renderSweepChart(points) {
        const minPt = points.reduce((a, b) => (a.score <= b.score ? a : b));
        const maxPt = points.reduce((a, b) => (a.score >= b.score ? a : b));
        el.safestTimeVal.textContent = `${formatHour(minPt.hour)} (${Math.round(minPt.score)}%)`;
        el.peakTimeVal.textContent = `${formatHour(maxPt.hour)} (${Math.round(maxPt.score)}%)`;
        el.spreadVal.textContent = `${(maxPt.score - minPt.score).toFixed(1)} pts`;
        el.sweepSummary.hidden = false;

        const svg = el.sweepChart;
        const svgNS = 'http://www.w3.org/2000/svg';
        svg.innerHTML = '';
        el.sweepEmpty.hidden = true;
        svg.removeAttribute('hidden');
        svg.style.display = 'block';
        svg.setAttribute('viewBox', '0 0 640 210');
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

        const W = 640; const H = 210; const padL = 42; const padR = 22; const padT = 22; const padB = 34;
        const innerW = W - padL - padR; const innerH = H - padT - padB;
        const yMax = Math.max(60, Math.min(100, Math.ceil((maxPt.score + 10) / 10) * 10));
        const yMin = Math.max(0, Math.floor((minPt.score - 10) / 10) * 10);
        const yRange = Math.max(10, yMax - yMin);
        const xFor = (i) => padL + (i / (points.length - 1)) * innerW;
        const yFor = (val) => padT + innerH - ((val - yMin) / yRange) * innerH;

        const defs = document.createElementNS(svgNS, 'defs');
        const grad = document.createElementNS(svgNS, 'linearGradient');
        grad.setAttribute('id', 'sweepGrad'); grad.setAttribute('x1', '0'); grad.setAttribute('x2', '0'); grad.setAttribute('y1', '0'); grad.setAttribute('y2', '1');
        const s1 = document.createElementNS(svgNS, 'stop'); s1.setAttribute('offset', '0%'); s1.setAttribute('stop-color', '#2563eb'); s1.setAttribute('stop-opacity', '0.32');
        const s2 = document.createElementNS(svgNS, 'stop'); s2.setAttribute('offset', '100%'); s2.setAttribute('stop-color', '#2563eb'); s2.setAttribute('stop-opacity', '0.02');
        grad.append(s1, s2); defs.appendChild(grad); svg.appendChild(defs);

        for (let step = 0; step <= 4; step += 1) {
            const val = yMin + (step / 4) * yRange;
            const y = yFor(val);
            const line = document.createElementNS(svgNS, 'line');
            line.setAttribute('x1', padL); line.setAttribute('x2', W - padR); line.setAttribute('y1', y); line.setAttribute('y2', y);
            line.setAttribute('stroke', 'currentColor'); line.setAttribute('stroke-opacity', '0.12');
            line.setAttribute('stroke-dasharray', step === 0 ? 'none' : '4 4');
            svg.appendChild(line);
            const lbl = document.createElementNS(svgNS, 'text');
            lbl.setAttribute('x', padL - 8); lbl.setAttribute('y', y + 4); lbl.setAttribute('text-anchor', 'end');
            lbl.setAttribute('font-size', '11'); lbl.setAttribute('fill', 'currentColor'); lbl.setAttribute('opacity', '0.6');
            lbl.textContent = `${Math.round(val)}%`; svg.appendChild(lbl);
        }

        const lineCoords = points.map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.score).toFixed(1)}`);
        const areaPath = document.createElementNS(svgNS, 'path');
        areaPath.setAttribute('d', `M${xFor(0)},${padT + innerH} L${lineCoords.join(' L')} L${xFor(points.length - 1)},${padT + innerH} Z`);
        areaPath.setAttribute('fill', 'url(#sweepGrad)'); svg.appendChild(areaPath);

        const poly = document.createElementNS(svgNS, 'polyline');
        poly.setAttribute('fill', 'none'); poly.setAttribute('stroke', '#2563eb'); poly.setAttribute('stroke-width', '3');
        poly.setAttribute('stroke-linejoin', 'round'); poly.setAttribute('stroke-linecap', 'round');
        poly.setAttribute('points', lineCoords.join(' ')); svg.appendChild(poly);

        points.forEach((p, i) => {
            const cx = xFor(i); const cy = yFor(p.score);
            const tier = getRiskTier(p.score, p.severityClass);
            const xl = document.createElementNS(svgNS, 'text');
            xl.setAttribute('x', cx); xl.setAttribute('y', H - 10); xl.setAttribute('text-anchor', 'middle');
            xl.setAttribute('font-size', '11'); xl.setAttribute('fill', 'currentColor'); xl.setAttribute('opacity', '0.65');
            xl.textContent = `${String(p.hour).padStart(2, '0')}:00`; svg.appendChild(xl);

            const dot = document.createElementNS(svgNS, 'circle');
            dot.setAttribute('cx', cx); dot.setAttribute('cy', cy);
            dot.setAttribute('r', p.hour === minPt.hour || p.hour === maxPt.hour ? '6.5' : '5');
            dot.setAttribute('fill', tier.color); dot.setAttribute('stroke', '#ffffff'); dot.setAttribute('stroke-width', '2');
            dot.style.cursor = 'pointer';
            dot.addEventListener('mouseenter', () => {
                const svgRect = svg.getBoundingClientRect();
                const contRect = el.sweepChartContainer.getBoundingClientRect();
                el.chartTooltip.textContent = `${formatHour(p.hour)} · ${p.score.toFixed(1)}% (${tier.label})`;
                el.chartTooltip.style.left = `${(cx / W) * svgRect.width + (svgRect.left - contRect.left)}px`;
                el.chartTooltip.style.top = `${(cy / H) * svgRect.height + (svgRect.top - contRect.top)}px`;
                el.chartTooltip.hidden = false;
            });
            dot.addEventListener('mouseleave', () => { el.chartTooltip.hidden = true; });
            dot.addEventListener('click', () => {
                el.hour.value = String(p.hour); syncRangeToInput(el.hour, el.hourRange); updateTimeContext();
                showToast(`Set hour to ${formatHour(p.hour)}.`);
            });
            svg.appendChild(dot);
        });
    }

    // ---- 7x24 Weekly Risk Heatmap ----
    async function runWeeklyHeatmap() {
        if (state.heatmapBusy) return;
        if (!validateForm()) { showToast('Fix input errors before generating the weekly heatmap.'); return; }

        const base = readCanonicalScenario();
        state.heatmapBusy = true;
        el.runHeatmapBtn.disabled = true;
        el.heatmapSpinner.hidden = false;
        el.heatmapBtnLabel.textContent = 'Generating...';
        el.heatmapProgressWrap.hidden = false;
        el.heatmapProgressFill.style.width = '0%';
        el.heatmapProgressText.textContent = '0 / 56';

        try {
            const matrix = [];
            let done = 0;
            for (let day = 0; day < 7; day += 1) {
                const payloads = SWEEP_HOURS.map((hour) => toApiPayload({ ...base, weekday: day, hour }));
                const preds = await predictMany(payloads);
                matrix.push(SWEEP_HOURS.map((hour, i) => ({
                    day, hour, score: Number(preds[i].risk_score), severityClass: Number(preds[i].severity_class)
                })));
                done += SWEEP_HOURS.length;
                el.heatmapProgressFill.style.width = `${Math.round((done / 56) * 100)}%`;
                el.heatmapProgressText.textContent = `${done} / 56`;
            }
            renderHeatmap(matrix);
            showToast('7×24 weekly heatmap ready.');
        } catch (err) {
            showToast(`Heatmap failed: ${err.message || 'Backend unavailable.'}`);
        } finally {
            state.heatmapBusy = false;
            el.runHeatmapBtn.disabled = false;
            el.heatmapSpinner.hidden = true;
            el.heatmapBtnLabel.textContent = 'Generate Weekly Heatmap';
            el.heatmapProgressWrap.hidden = true;
        }
    }

    function renderHeatmap(matrix) {
        const flat = matrix.flat();
        const best = flat.reduce((a, b) => (a.score <= b.score ? a : b));
        const worst = flat.reduce((a, b) => (a.score >= b.score ? a : b));
        const avg = flat.reduce((a, b) => a + b.score, 0) / flat.length;

        el.heatmapBestVal.textContent = `${WEEKDAYS[best.day].slice(0, 3)} ${formatHour(best.hour)} (${Math.round(best.score)}%)`;
        el.heatmapWorstVal.textContent = `${WEEKDAYS[worst.day].slice(0, 3)} ${formatHour(worst.hour)} (${Math.round(worst.score)}%)`;
        el.heatmapAvgVal.textContent = `${avg.toFixed(1)}%`;
        el.heatmapSummary.hidden = false;

        el.heatmapEmpty.hidden = true;
        el.heatmapGrid.hidden = false;
        el.heatmapLegend.hidden = false;
        el.heatmapGrid.innerHTML = '';

        // Top-left spacer + hour headers
        el.heatmapGrid.appendChild(document.createElement('div'));
        SWEEP_HOURS.forEach((h) => {
            const hd = document.createElement('div'); hd.className = 'hm-header';
            hd.textContent = `${String(h).padStart(2, '0')}:00`;
            el.heatmapGrid.appendChild(hd);
        });

        matrix.forEach((row, dayIdx) => {
            const dl = document.createElement('div'); dl.className = 'hm-day';
            dl.textContent = WEEKDAYS[dayIdx].slice(0, 3);
            el.heatmapGrid.appendChild(dl);

            row.forEach((cell) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'hm-cell';
                if (cell.day === best.day && cell.hour === best.hour) btn.classList.add('hm-best');
                if (cell.day === worst.day && cell.hour === worst.hour) btn.classList.add('hm-worst');
                btn.style.background = interpolateRiskColor(cell.score, best.score, worst.score);
                btn.textContent = `${Math.round(cell.score)}%`;
                btn.setAttribute('aria-label', `${WEEKDAYS[cell.day]} ${formatHour(cell.hour)}: ${cell.score.toFixed(1)} percent risk`);

                btn.addEventListener('mouseenter', () => {
                    const rect = btn.getBoundingClientRect();
                    const wrapRect = el.heatmapWrap.getBoundingClientRect();
                    el.heatmapTooltip.textContent = `${WEEKDAYS[cell.day]} · ${formatHour(cell.hour)} · ${cell.score.toFixed(1)}%`;
                    el.heatmapTooltip.style.left = `${rect.left - wrapRect.left + rect.width / 2}px`;
                    el.heatmapTooltip.style.top = `${rect.top - wrapRect.top}px`;
                    el.heatmapTooltip.hidden = false;
                });
                btn.addEventListener('mouseleave', () => { el.heatmapTooltip.hidden = true; });
                btn.addEventListener('click', () => {
                    el.weekday.value = String(cell.day);
                    el.hour.value = String(cell.hour);
                    syncRangeToInput(el.hour, el.hourRange);
                    updateTimeContext();
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    showToast(`Selected ${WEEKDAYS[cell.day]} ${formatHour(cell.hour)}.`);
                });
                el.heatmapGrid.appendChild(btn);
            });
        });
    }

    // ---- Comparison, History & Sharing ----
    function pinCurrentScenario() {
        if (!state.lastResult || !state.lastScenario) return;
        state.compare.unshift({ id: Date.now(), scenario: state.lastScenario, score: state.lastResult.risk_score, severityClass: state.lastResult.severity_class });
        if (state.compare.length > 3) state.compare = state.compare.slice(0, 3);
        saveJson(STORAGE_COMPARE, state.compare);
        renderCompareList();
        showToast('Scenario pinned for comparison.');
    }

    function renderCompareList() {
        const items = state.compare;
        el.compareEmpty.hidden = items.length > 0;
        el.compareList.hidden = items.length === 0;
        el.clearCompareBtn.hidden = items.length === 0;
        el.compareList.innerHTML = '';
        if (items.length === 0) return;
        const baseline = items[items.length - 1].score;

        items.forEach((item, idx) => {
            const tier = getRiskTier(item.score, item.severityClass);
            const s = item.scenario;
            const diff = item.score - baseline;
            const card = document.createElement('div'); card.className = 'compare-item';
            const top = document.createElement('div'); top.className = 'compare-top';
            const title = document.createElement('span'); title.className = 'compare-title';
            title.textContent = `${s.weather} · ${formatHour(s.hour)} (${WEEKDAYS[s.weekday].slice(0, 3)})`;
            const sw = document.createElement('div'); sw.className = 'compare-score-wrap';
            const sp = document.createElement('span'); sp.textContent = `${Math.round(item.score)}%`; sp.style.color = tier.color; sw.appendChild(sp);
            if (idx < items.length - 1) {
                const d = document.createElement('span'); d.className = `delta-badge ${diff > 0.5 ? 'delta-up' : diff < -0.5 ? 'delta-down' : 'delta-flat'}`;
                d.textContent = `${diff >= 0 ? '+' : ''}${Math.round(diff)}`; sw.appendChild(d);
            } else if (items.length > 1) {
                const b = document.createElement('span'); b.className = 'delta-badge delta-flat'; b.textContent = 'BASE'; sw.appendChild(b);
            }
            top.append(title, sw);
            const meta = document.createElement('div'); meta.className = 'compare-meta';
            meta.textContent = `${formatTemp(s.tempF)} · Vis ${formatVis(s.visibilityMi)} · ${MONTHS[s.month - 1].slice(0, 3)} · ${tier.label}`;
            const bg = document.createElement('div'); bg.className = 'compare-bar-bg';
            const fill = document.createElement('div'); fill.className = 'compare-bar-fill';
            fill.style.width = `${clamp(item.score, 2, 100)}%`; fill.style.background = tier.color; bg.appendChild(fill);
            const act = document.createElement('div'); act.className = 'compare-actions';
            const lb = document.createElement('button'); lb.type = 'button'; lb.className = 'link-btn'; lb.textContent = 'Load';
            lb.addEventListener('click', () => { applyScenario(s); showToast('Scenario restored into form.'); });
            const rb = document.createElement('button'); rb.type = 'button'; rb.className = 'link-btn link-btn-danger'; rb.textContent = 'Remove';
            rb.addEventListener('click', () => { state.compare = state.compare.filter((c) => c.id !== item.id); saveJson(STORAGE_COMPARE, state.compare); renderCompareList(); });
            act.append(lb, rb);
            card.append(top, meta, bg, act);
            el.compareList.appendChild(card);
        });
    }

    function addHistoryEntry(scenario, score, severityClass) {
        state.history.unshift({ id: Date.now(), timestamp: new Date().toISOString(), scenario, score: Number(score.toFixed(2)), severityClass: Number(severityClass) });
        if (state.history.length > 15) state.history = state.history.slice(0, 15);
        saveJson(STORAGE_HISTORY, state.history);
        renderHistory();
    }

    function renderHistory() {
        const hasItems = state.history.length > 0;
        el.historyEmpty.hidden = hasItems;
        el.historyTableWrap.hidden = !hasItems;
        el.clearHistoryBtn.hidden = !hasItems;
        el.exportCsvBtn.disabled = !hasItems;
        el.historyBody.innerHTML = '';

        state.history.forEach((item) => {
            const s = item.scenario; const tier = getRiskTier(item.score, item.severityClass);
            const tr = document.createElement('tr'); tr.title = 'Click to load these conditions';
            const d = new Date(item.timestamp);
            const cells = [
                Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                s.weather,
                `${formatTemp(s.tempF)} · ${formatVis(s.visibilityMi)}`,
                `${WEEKDAYS[s.weekday].slice(0, 3)} ${formatHour(s.hour)}`
            ];
            cells.forEach((txt) => { const td = document.createElement('td'); td.textContent = txt; tr.appendChild(td); });
            const rTd = document.createElement('td'); rTd.style.fontFamily = 'var(--font-mono)'; rTd.style.fontWeight = '700'; rTd.textContent = `${item.score.toFixed(1)}%`; tr.appendChild(rTd);
            const stTd = document.createElement('td');
            const badge = document.createElement('span'); badge.className = 'mini-badge'; badge.textContent = tier.label; badge.style.background = tier.badgeBg; badge.style.color = tier.badgeText;
            stTd.appendChild(badge); tr.appendChild(stTd);
            const actTd = document.createElement('td'); const lt = document.createElement('span'); lt.className = 'link-btn'; lt.textContent = 'Restore'; actTd.appendChild(lt); tr.appendChild(actTd);
            tr.addEventListener('click', () => { applyScenario(s); window.scrollTo({ top: 0, behavior: 'smooth' }); showToast('Restored scenario from history.'); });
            el.historyBody.appendChild(tr);
        });
    }

    function exportHistoryCsv() {
        if (state.history.length === 0) return;
        const headers = ['Timestamp', 'Weather', 'Temp_F', 'Visibility_mi', 'Wind_mph', 'Humidity', 'Hour', 'Weekday', 'Month', 'Junction', 'Signal', 'Crossing', 'Stop', 'Risk_Score', 'Severity_Class'];
        const rows = state.history.map((h) => {
            const s = h.scenario;
            return [h.timestamp, `"${s.weather}"`, s.tempF, s.visibilityMi, s.windMph, s.humidity, s.hour, WEEKDAYS[s.weekday], MONTHS[s.month - 1], s.junction ? 1 : 0, s.signal ? 1 : 0, s.crossing ? 1 : 0, s.stop ? 1 : 0, h.score, h.severityClass].join(',');
        });
        const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `traffic-risk-history-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
        showToast('Exported prediction history CSV.');
    }

    async function copyText(text, successMsg) {
        try { await navigator.clipboard.writeText(text); showToast(successMsg); }
        catch { showToast('Clipboard blocked — copy manually.'); }
    }

    function buildShareUrl() {
        const s = readCanonicalScenario();
        const params = new URLSearchParams({
            weather: s.weather, temp: String(s.tempF), vis: String(s.visibilityMi), wind: String(s.windMph),
            hum: String(s.humidity), hour: String(s.hour), day: String(s.weekday), month: String(s.month),
            j: s.junction ? '1' : '0', sig: s.signal ? '1' : '0', cr: s.crossing ? '1' : '0', st: s.stop ? '1' : '0'
        });
        return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    }

    function loadScenarioFromUrl() {
        const q = new URLSearchParams(window.location.search);
        if (!q.has('weather') && !q.has('hour')) return false;
        applyScenario({
            ...DEFAULTS,
            weather: q.get('weather') || DEFAULTS.weather,
            tempF: clamp(parseFloat(q.get('temp')) || DEFAULTS.tempF, -60, 140),
            visibilityMi: clamp(parseFloat(q.get('vis')) || DEFAULTS.visibilityMi, 0, 50),
            windMph: clamp(parseFloat(q.get('wind')) || DEFAULTS.windMph, 0, 150),
            humidity: clamp(parseFloat(q.get('hum')) || DEFAULTS.humidity, 0, 100),
            hour: clamp(parseInt(q.get('hour'), 10) || DEFAULTS.hour, 0, 23),
            weekday: clamp(parseInt(q.get('day'), 10) || DEFAULTS.weekday, 0, 6),
            month: clamp(parseInt(q.get('month'), 10) || DEFAULTS.month, 1, 12),
            junction: q.get('j') === '1', signal: q.get('sig') === '1', crossing: q.get('cr') === '1', stop: q.get('st') === '1'
        });
        showToast('Loaded shared scenario from URL.');
        return true;
    }

    function randomizeScenario() {
        const weathers = ['Clear', 'Partly Cloudy', 'Overcast', 'Fog', 'Rain', 'Heavy Rain', 'Thunderstorm', 'Snow'];
        const w = weathers[Math.floor(Math.random() * weathers.length)];
        applyScenario({
            ...DEFAULTS,
            weather: w,
            tempF: w === 'Snow' ? Math.round(12 + Math.random() * 20) : Math.round(35 + Math.random() * 62),
            visibilityMi: ['Fog', 'Snow', 'Heavy Rain'].includes(w) ? Number((0.2 + Math.random() * 2.5).toFixed(1)) : Number((4 + Math.random() * 8).toFixed(1)),
            windMph: ['Thunderstorm', 'Snow'].includes(w) ? Math.round(12 + Math.random() * 28) : Math.round(2 + Math.random() * 14),
            humidity: ['Rain', 'Heavy Rain', 'Fog', 'Snow', 'Thunderstorm'].includes(w) ? Math.round(75 + Math.random() * 23) : Math.round(30 + Math.random() * 40),
            hour: Math.floor(Math.random() * 24), weekday: Math.floor(Math.random() * 7), month: 1 + Math.floor(Math.random() * 12),
            junction: Math.random() > 0.5, signal: Math.random() > 0.6, crossing: Math.random() > 0.65, stop: Math.random() > 0.75
        });
        document.querySelectorAll('.chip[data-preset]').forEach((c) => c.classList.remove('active'));
        showToast(`Random scenario: ${w}`);
    }

    // ---- PWA ----
    function initPwa() {
        if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
            navigator.serviceWorker.register('./sw.js').catch(() => { /* ignore */ });
        }
        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            state.deferredPrompt = e;
            el.installPwaBtn.hidden = false;
        });
        el.installPwaBtn.addEventListener('click', async () => {
            if (!state.deferredPrompt) return;
            state.deferredPrompt.prompt();
            await state.deferredPrompt.userChoice;
            state.deferredPrompt = null;
            el.installPwaBtn.hidden = true;
        });
        window.addEventListener('appinstalled', () => {
            el.installPwaBtn.hidden = true;
            showToast('Traffic Risk Intelligence installed!');
        });
    }

    // ---- Events ----
    function bindEvents() {
        el.riskForm.addEventListener('submit', analyzeRisk);
        el.retryBtn.addEventListener('click', analyzeRisk);
        el.apiHealthBtn.addEventListener('click', checkApiHealth);
        el.fetchCityWeatherBtn.addEventListener('click', handleCityWeather);
        el.cityInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); handleCityWeather(); } });
        el.geoWeatherBtn.addEventListener('click', handleGeoWeather);

        el.themeToggle.addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
        const onUnitSwitch = (unit) => {
            if (state.unit === unit) return;
            state.unit = unit;
            applyUnitLabels(true);
            if (state.lastResult && state.lastScenario) {
                el.analysisText.textContent = buildContextualAnalysis(state.lastScenario, state.lastResult.risk_score);
            }
            renderCompareList();
            renderHistory();
        };
        el.unitImperial.addEventListener('click', () => onUnitSwitch('imperial'));
        el.unitMetric.addEventListener('click', () => onUnitSwitch('metric'));

        [[el.temp, el.tempRange], [el.visibility, el.visibilityRange], [el.wind, el.windRange], [el.humidity, el.humidityRange], [el.hour, el.hourRange]]
            .forEach(([numInput, rangeInput]) => {
                rangeInput.addEventListener('input', () => { numInput.value = rangeInput.value; if (numInput === el.hour) updateTimeContext(); validateForm(); });
                numInput.addEventListener('input', () => { syncRangeToInput(numInput, rangeInput); if (numInput === el.hour) updateTimeContext(); validateForm(); });
            });

        document.querySelectorAll('.chip[data-preset]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const preset = PRESETS[btn.dataset.preset]; if (!preset) return;
                document.querySelectorAll('.chip[data-preset]').forEach((c) => c.classList.remove('active'));
                btn.classList.add('active'); applyScenario({ ...DEFAULTS, ...preset });
                showToast(`Preset loaded: ${preset.label}`);
            });
        });

        document.querySelectorAll('.chip[data-route]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const r = QUICK_ROUTES[btn.dataset.route]; if (!r) return;
                el.originInput.value = r.origin; el.destInput.value = r.dest;
                handleAnalyzeRoute();
            });
        });

        el.analyzeRouteBtn.addEventListener('click', handleAnalyzeRoute);
        el.clearRouteBtn.addEventListener('click', () => {
            state.mapPins = [];
            if (state.mapLayer) state.mapLayer.clearLayers();
            el.routeSummary.hidden = true;
            el.waypointList.hidden = true;
            el.waypointEmpty.hidden = false;
            showToast('Cleared route pins.');
        });

        el.randomScenarioBtn.addEventListener('click', randomizeScenario);
        el.resetDefaultsBtn.addEventListener('click', () => {
            document.querySelectorAll('.chip[data-preset]').forEach((c) => c.classList.remove('active'));
            applyScenario(DEFAULTS); showToast('Reset to default conditions.');
        });

        el.compareBtn.addEventListener('click', pinCurrentScenario);
        el.shareBtn.addEventListener('click', () => copyText(buildShareUrl(), 'Shareable scenario link copied!'));
        el.runSweepBtn.addEventListener('click', run24HourSweep);
        el.runHeatmapBtn.addEventListener('click', runWeeklyHeatmap);

        el.clearCompareBtn.addEventListener('click', () => { state.compare = []; saveJson(STORAGE_COMPARE, state.compare); renderCompareList(); });
        el.copyJsonBtn.addEventListener('click', () => {
            if (!state.lastPayload || !state.lastResult) return;
            copyText(JSON.stringify({ request: state.lastPayload, response: state.lastResult }, null, 2), 'Prediction JSON copied!');
        });
        el.exportCsvBtn.addEventListener('click', exportHistoryCsv);
        el.clearHistoryBtn.addEventListener('click', () => { state.history = []; saveJson(STORAGE_HISTORY, state.history); renderHistory(); showToast('History cleared.'); });

        // Modal + tabs
        el.infoModalBtn.addEventListener('click', () => { el.infoModal.hidden = false; el.closeModalBtn.focus(); });
        el.closeModalBtn.addEventListener('click', () => { el.infoModal.hidden = true; el.infoModalBtn.focus(); });
        el.infoModal.addEventListener('click', (e) => { if (e.target === el.infoModal) el.infoModal.hidden = true; });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.infoModal.hidden) { el.infoModal.hidden = true; el.infoModalBtn.focus(); } });

        document.querySelectorAll('.modal-tab').forEach((tab) => {
            tab.addEventListener('click', () => {
                const target = tab.dataset.tab;
                document.querySelectorAll('.modal-tab').forEach((t) => {
                    const active = t === tab;
                    t.classList.toggle('active', active);
                    t.setAttribute('aria-selected', String(active));
                });
                document.querySelectorAll('.tab-panel').forEach((panel) => {
                    panel.hidden = panel.dataset.panel !== target;
                });
            });
        });
    }

    function init() {
        cacheElements();
        applyTheme(state.theme);
        applyUnitLabels(false);
        if (!loadScenarioFromUrl()) applyScenario(DEFAULTS);
        renderCompareList();
        renderHistory();
        renderFeatureImportanceBars(null);
        initRouteMap();
        initPwa();
        bindEvents();
        checkApiHealth();
        fetchMetadataOnce();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
