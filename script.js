(() => {
    'use strict';

    const API_BASE = 'https://aryan7004-traffic-risk-api.hf.space';
    const PREDICT_URL = `${API_BASE}/predict`;
    const BATCH_URL = `${API_BASE}/predict/batch`;
    const STORAGE_HISTORY = 'tri_history_v2';
    const STORAGE_COMPARE = 'tri_compare_v2';
    const STORAGE_THEME = 'tri_theme_v2';
    const STORAGE_UNIT = 'tri_unit_v2';
    const GAUGE_CIRCUMFERENCE = 2 * Math.PI * 76;
    const SWEEP_HOURS = [0, 3, 6, 9, 12, 15, 18, 21];
    const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    const DEFAULTS = {
        weather: 'Clear',
        tempF: 72,
        visibilityMi: 10,
        windMph: 5,
        humidity: 50,
        hour: 14,
        weekday: 4,
        month: 5,
        junction: false,
        signal: false,
        crossing: false,
        stop: false,
        pressure: 29.92,
        distance: 1.0,
        railway: false,
        roundabout: false,
        giveWay: false,
        station: false
    };

    const PRESETS = {
        clear_commute: {
            label: 'Clear Commute',
            weather: 'Clear', tempF: 72, visibilityMi: 10, windMph: 5, humidity: 48,
            hour: 14, weekday: 4, month: 5,
            junction: false, signal: false, crossing: false, stop: false
        },
        rush_rain: {
            label: 'Rush Hour Rain',
            weather: 'Rain', tempF: 52, visibilityMi: 2.5, windMph: 14, humidity: 88,
            hour: 18, weekday: 0, month: 10,
            junction: true, signal: true, crossing: true, stop: false
        },
        night_fog: {
            label: 'Dense Night Fog',
            weather: 'Fog', tempF: 39, visibilityMi: 0.2, windMph: 3, humidity: 96,
            hour: 2, weekday: 5, month: 11,
            junction: true, signal: false, crossing: false, stop: true
        },
        winter_snow: {
            label: 'Winter Blizzard',
            weather: 'Snow', tempF: 19, visibilityMi: 0.5, windMph: 26, humidity: 85,
            hour: 7, weekday: 3, month: 1,
            junction: true, signal: true, crossing: true, stop: true
        },
        thunderstorm: {
            label: 'Thunderstorm',
            weather: 'Thunderstorm', tempF: 64, visibilityMi: 1.2, windMph: 34, humidity: 93,
            hour: 20, weekday: 2, month: 7,
            junction: false, signal: false, crossing: false, stop: false
        }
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
        isBusy: false,
        sweepBusy: false,
        toastTimer: null
    };

    const el = {};

    function cacheElements() {
        const ids = [
            'apiHealthBtn', 'healthDot', 'healthText',
            'unitImperial', 'unitMetric', 'themeToggle', 'themeIconSun', 'themeIconMoon',
            'infoModalBtn', 'infoModal', 'closeModalBtn',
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
            'analysisText', 'driversBox', 'driversList', 'advisoryBox', 'advisoryList',
            'runSweepBtn', 'sweepSpinner', 'sweepBtnLabel', 'sweepSummary',
            'safestTimeVal', 'peakTimeVal', 'spreadVal', 'sweepChartContainer',
            'sweepEmpty', 'sweepChart', 'chartTooltip',
            'compareEmpty', 'compareList', 'clearCompareBtn',
            'historyEmpty', 'historyTableWrap', 'historyBody',
            'copyJsonBtn', 'exportCsvBtn', 'clearHistoryBtn', 'toast'
        ];
        ids.forEach((id) => { el[id] = document.getElementById(id); });
    }

    // ---- Utility Helpers ----
    function loadJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            const parsed = raw ? JSON.parse(raw) : fallback;
            return Array.isArray(parsed) ? parsed : fallback;
        } catch {
            return fallback;
        }
    }

    function saveJson(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch {
            // Storage quota exceeded or unavailable
        }
    }

    function clamp(num, min, max) {
        return Math.min(max, Math.max(min, num));
    }

    function fToC(f) { return (f - 32) * (5 / 9); }
    function cToF(c) { return (c * 9 / 5) + 32; }
    function miToKm(mi) { return mi * 1.60934; }
    function kmToMi(km) { return km / 1.60934; }
    function formatVis(mi) {
        return state.unit === 'metric' ? `${miToKm(mi).toFixed(1)} km` : `${Number(mi).toFixed(1)} mi`;
    }
    function formatWind(mph) {
        return state.unit === 'metric' ? `${Math.round(miToKm(mph))} km/h` : `${Math.round(mph)} mph`;
    }

    function formatHour(hour) {
        const h = ((Math.round(hour) % 24) + 24) % 24;
        const suffix = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 === 0 ? 12 : h % 12;
        return `${h12}:00 ${suffix}`;
    }

    function getDayPeriod(hour) {
        if (hour >= 5 && hour < 7) return 'Dawn';
        if (hour >= 7 && hour < 10) return 'AM Rush';
        if (hour >= 10 && hour < 16) return 'Daytime';
        if (hour >= 16 && hour < 19) return 'PM Rush';
        if (hour >= 19 && hour < 21) return 'Dusk';
        return 'Night';
    }

    function showToast(msg) {
        el.toast.textContent = msg;
        el.toast.hidden = false;
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => { el.toast.hidden = true; }, 2800);
    }

    function getRiskTier(score, severityClass) {
        if (score >= 70) {
            return { label: 'CRITICAL RISK', cls: 'status-critical', color: '#f43f5e', textColor: '#fda4af', badgeBg: 'rgba(225,29,72,0.18)', badgeText: '#e11d48' };
        }
        if (score >= 50 || severityClass === 1) {
            return { label: 'HIGH RISK', cls: 'status-high', color: '#f97316', textColor: '#fdba74', badgeBg: 'rgba(249,115,22,0.18)', badgeText: '#c2410c' };
        }
        if (score >= 35) {
            return { label: 'MODERATE WATCH', cls: 'status-warn', color: '#f59e0b', textColor: '#fde68a', badgeBg: 'rgba(245,158,11,0.2)', badgeText: '#b45309' };
        }
        return { label: 'LOW RISK', cls: 'status-safe', color: '#10b981', textColor: '#6ee7b7', badgeBg: 'rgba(16,185,129,0.18)', badgeText: '#047857' };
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
            el.temp.min = '-50'; el.temp.max = '60';
            el.tempRange.min = '-30'; el.tempRange.max = '50';
            el.visibility.max = '80'; el.visibilityRange.max = '24';
            el.wind.max = '240'; el.windRange.max = '100';
            if (convertValues) {
                if (Number.isFinite(currentTemp)) el.temp.value = Math.round(fToC(currentTemp));
                if (Number.isFinite(currentVis)) el.visibility.value = (miToKm(currentVis)).toFixed(1);
                if (Number.isFinite(currentWind)) el.wind.value = (miToKm(currentWind)).toFixed(1);
            }
        } else {
            el.temp.min = '-60'; el.temp.max = '140';
            el.tempRange.min = '-20'; el.tempRange.max = '120';
            el.visibility.max = '50'; el.visibilityRange.max = '15';
            el.wind.max = '150'; el.windRange.max = '60';
            if (convertValues) {
                if (Number.isFinite(currentTemp)) el.temp.value = Math.round(cToF(currentTemp));
                if (Number.isFinite(currentVis)) el.visibility.value = (kmToMi(currentVis)).toFixed(1);
                if (Number.isFinite(currentWind)) el.wind.value = (kmToMi(currentWind)).toFixed(1);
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
        if (Number.isFinite(h) && h >= 0 && h <= 23) {
            el.timeContextBadge.textContent = `${formatHour(h)} · ${getDayPeriod(h)}`;
        } else {
            el.timeContextBadge.textContent = 'Invalid hour';
        }
    }

    // ---- Form Read / Write / Validation ----
    function readCanonicalScenario() {
        const rawTemp = parseFloat(el.temp.value);
        const rawVis = parseFloat(el.visibility.value);
        const rawWind = parseFloat(el.wind.value);
        const isMetric = state.unit === 'metric';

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
            Hour: s.hour,
            Weekday: s.weekday,
            Month: s.month,
            Temperature: s.tempF,
            Visibility: s.visibilityMi,
            Wind_Speed: s.windMph,
            Humidity: s.humidity,
            Junction: s.junction ? 1 : 0,
            Traffic_Signal: s.signal ? 1 : 0,
            Crossing: s.crossing ? 1 : 0,
            Stop: s.stop ? 1 : 0,
            Weather: s.weather,
            // Optional extended fields (used when upgraded api.py is deployed)
            Sunrise_Sunset_Night: (s.hour < 6 || s.hour >= 19) ? 1 : 0,
            Pressure: s.pressure,
            Distance: s.distance,
            Railway: s.railway ? 1 : 0,
            Roundabout: s.roundabout ? 1 : 0,
            Give_Way: s.giveWay ? 1 : 0,
            Station: s.station ? 1 : 0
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
        if (s.pressure !== undefined) el.pressure.value = s.pressure;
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

    function setFieldError(inputEl, errorEl, message) {
        if (message) {
            inputEl.setAttribute('aria-invalid', 'true');
            errorEl.textContent = message;
            errorEl.classList.add('visible');
            return false;
        }
        inputEl.removeAttribute('aria-invalid');
        errorEl.textContent = '';
        errorEl.classList.remove('visible');
        return true;
    }

    function clearValidationErrors() {
        [
            [el.temp, el.tempError],
            [el.visibility, el.visibilityError],
            [el.wind, el.windError],
            [el.humidity, el.humidityError],
            [el.hour, el.hourError]
        ].forEach(([inp, err]) => setFieldError(inp, err, ''));
    }

    function validateForm() {
        let valid = true;
        const tMin = parseFloat(el.temp.min);
        const tMax = parseFloat(el.temp.max);
        const tVal = parseFloat(el.temp.value);
        if (!Number.isFinite(tVal) || tVal < tMin || tVal > tMax) {
            valid = setFieldError(el.temp, el.tempError, `Enter a value between ${tMin} and ${tMax}.`) && valid;
        } else {
            setFieldError(el.temp, el.tempError, '');
        }

        const vMax = parseFloat(el.visibility.max);
        const vVal = parseFloat(el.visibility.value);
        if (!Number.isFinite(vVal) || vVal < 0 || vVal > vMax) {
            valid = setFieldError(el.visibility, el.visibilityError, `Enter a value between 0 and ${vMax}.`) && valid;
        } else {
            setFieldError(el.visibility, el.visibilityError, '');
        }

        const wMax = parseFloat(el.wind.max);
        const wVal = parseFloat(el.wind.value);
        if (!Number.isFinite(wVal) || wVal < 0 || wVal > wMax) {
            valid = setFieldError(el.wind, el.windError, `Enter a value between 0 and ${wMax}.`) && valid;
        } else {
            setFieldError(el.wind, el.windError, '');
        }

        const hVal = parseFloat(el.humidity.value);
        if (!Number.isFinite(hVal) || hVal < 0 || hVal > 100) {
            valid = setFieldError(el.humidity, el.humidityError, 'Enter humidity between 0 and 100%.') && valid;
        } else {
            setFieldError(el.humidity, el.humidityError, '');
        }

        const hrRaw = el.hour.value.trim();
        const hrVal = Number(hrRaw);
        if (hrRaw === '' || !Number.isInteger(hrVal) || hrVal < 0 || hrVal > 23) {
            valid = setFieldError(el.hour, el.hourError, 'Enter a whole hour from 0 to 23.') && valid;
        } else {
            setFieldError(el.hour, el.hourError, '');
        }

        return valid;
    }

    // ---- Health Check ----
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
        } finally {
            clearTimeout(timer);
        }
    }

    // ---- Contextual Insights & Safety Advisory ----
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
            return `Model estimates lower historical severity (${Math.round(score)}%), though active risk factors remain: ${signals.slice(0, 3).join(', ')}. Stay attentive.`;
        }
        return `Conditions align closely with lower-severity historical incidents. Clear visibility and benign weather keep predicted severity risk contained.`;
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
            const label = s.tempF <= 32 ? 'Freeze / Ice' : 'High Wind';
            drivers.push({ name: 'Secondary Hazard', tag: label, level: 'high' });
        } else if (s.windMph >= 15 || s.humidity >= 88) {
            drivers.push({ name: 'Secondary Hazard', tag: s.windMph >= 15 ? 'Gusty Wind' : 'High Humidity', level: 'med' });
        }

        return drivers;
    }

    function buildAdvisories(s, score) {
        const tips = [];
        if (s.visibilityMi <= 2) tips.push('Switch to low-beam headlights (or fog lights) and extend following distance to 6+ seconds.');
        if (s.tempF <= 32) tips.push('Assume bridges, overpasses, and shaded lanes may hold black ice — avoid abrupt braking.');
        if (['Rain', 'Light Rain', 'Heavy Rain', 'Thunderstorm', 'Drizzle'].includes(s.weather)) {
            tips.push('Watch for hydroplaning in wheel ruts and avoid standing water.');
        }
        if (['Snow', 'Light Snow', 'Light Freezing Rain', 'Hail'].includes(s.weather)) {
            tips.push('Reduce speed significantly and increase braking distance on packed snow or slush.');
        }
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

    // ---- Render Prediction Result ----
    function renderResult(data, scenario, elapsedMs) {
        const score = clamp(Number(data.risk_score), 0, 100);
        if (!Number.isFinite(score)) {
            throw new Error('Invalid risk score returned from API.');
        }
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

        // Gauge animation
        const offset = GAUGE_CIRCUMFERENCE * (1 - score / 100);
        el.gaugeArc.style.stroke = tier.color;
        el.gaugeArc.style.strokeDashoffset = String(offset);
        el.gaugeWrap.setAttribute('aria-label', `${Math.round(score)} percent predicted severe risk, status ${tier.label}`);

        el.riskScore.textContent = `${Math.round(score)}%`;
        el.riskScore.style.color = tier.textColor;

        // 5-segment meter
        const lit = Math.max(1, Math.min(5, Math.ceil((score / 100) * 5)));
        for (let i = 1; i <= 5; i += 1) {
            const seg = document.getElementById(`seg${i}`);
            seg.style.background = i <= lit ? tier.color : 'rgba(255,255,255,0.1)';
        }

        el.modelClassRow.hidden = false;
        el.modelClassText.textContent = severityClass === 1 ? 'Class 1 (Severe)' : 'Class 0 (Minor)';
        el.analysisText.textContent = buildContextualAnalysis(scenario, score);

        // Drivers
        el.driversList.innerHTML = '';
        computeDrivers(scenario).forEach((d) => {
            const li = document.createElement('li');
            li.className = 'driver-item';
            const name = document.createElement('span');
            name.className = 'driver-name';
            name.textContent = d.name;
            const pill = document.createElement('span');
            pill.className = `driver-pill driver-${d.level}`;
            pill.textContent = d.tag;
            li.append(name, pill);
            el.driversList.appendChild(li);
        });
        el.driversBox.hidden = false;

        // Safety Advisory
        el.advisoryList.innerHTML = '';
        buildAdvisories(scenario, score).forEach((tip) => {
            const li = document.createElement('li');
            li.textContent = tip;
            el.advisoryList.appendChild(li);
        });
        el.advisoryBox.hidden = false;

        // Update health pill as online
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
        for (let i = 1; i <= 5; i += 1) {
            document.getElementById(`seg${i}`).style.background = 'rgba(255,255,255,0.1)';
        }
        el.errorMessage.textContent = message;
        el.errorBox.hidden = false;
    }

    // ---- API Call ----
    async function requestPrediction(payload, timeoutMs = 45000) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await fetch(PREDICT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: controller.signal
            });
            if (!response.ok) {
                let detail = `Server returned HTTP ${response.status}.`;
                try {
                    const errBody = await response.json();
                    if (typeof errBody.detail === 'string') detail = errBody.detail;
                    else if (Array.isArray(errBody.detail) && errBody.detail[0]?.msg) {
                        detail = `Validation error: ${errBody.detail[0].msg}`;
                    }
                } catch { /* ignore */ }
                throw new Error(detail);
            }
            const data = await response.json();
            if (typeof data.risk_score !== 'number' || !Number.isFinite(data.risk_score)) {
                throw new Error('Malformed prediction payload received from backend.');
            }
            return data;
        } finally {
            clearTimeout(timer);
        }
    }

    async function analyzeRisk(event) {
        if (event) event.preventDefault();
        if (state.isBusy) return;
        if (!validateForm()) {
            showToast('Please fix highlighted input values.');
            return;
        }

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
            const sec = ((performance.now() - startedAt) / 1000).toFixed(1);
            el.btnLabel.textContent = `Analyzing (${sec}s)...`;
            if (performance.now() - startedAt > 3000) {
                el.coldStartNotice.hidden = false;
            }
        }, 200);

        try {
            const data = await requestPrediction(payload);
            const elapsedMs = Math.round(performance.now() - startedAt);
            renderResult(data, scenario, elapsedMs);
            addHistoryEntry(scenario, data.risk_score, data.severity_class);
        } catch (err) {
            const msg = err.name === 'AbortError'
                ? 'Request timed out after 45s. The Hugging Face server may still be waking up — please retry.'
                : (err.message || 'Unable to reach the ML backend. Please check connectivity and retry.');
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

    // ---- 24-Hour Risk Curve ----
    async function run24HourSweep() {
        if (state.sweepBusy) return;
        if (!validateForm()) {
            showToast('Fix input errors before running the 24-hour sweep.');
            return;
        }

        const baseScenario = readCanonicalScenario();
        state.sweepBusy = true;
        el.runSweepBtn.disabled = true;
        el.sweepSpinner.hidden = false;
        el.sweepBtnLabel.textContent = 'Sweeping...';

        try {
            let points = null;
            // Try batch endpoint only once per session (upgraded api.py), otherwise use parallel /predict
            if (state.batchSupported !== false) {
                try {
                    const payloads = SWEEP_HOURS.map((h) => toApiPayload({ ...baseScenario, hour: h }));
                    const batchRes = await fetch(BATCH_URL, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ items: payloads })
                    });
                    if (batchRes.ok) {
                        state.batchSupported = true;
                        const batchData = await batchRes.json();
                        if (Array.isArray(batchData.predictions) && batchData.predictions.length === SWEEP_HOURS.length) {
                            points = SWEEP_HOURS.map((hour, i) => ({
                                hour,
                                score: Number(batchData.predictions[i].risk_score),
                                severityClass: Number(batchData.predictions[i].severity_class)
                            }));
                        }
                    } else if (batchRes.status === 404 || batchRes.status === 405) {
                        state.batchSupported = false;
                    }
                } catch {
                    state.batchSupported = false;
                }
            }

            if (!points) {
                const results = await Promise.all(
                    SWEEP_HOURS.map(async (hour) => {
                        const data = await requestPrediction(toApiPayload({ ...baseScenario, hour }), 45000);
                        return { hour, score: Number(data.risk_score), severityClass: Number(data.severity_class) };
                    })
                );
                points = results;
            }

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
        const spread = maxPt.score - minPt.score;

        el.safestTimeVal.textContent = `${formatHour(minPt.hour)} (${Math.round(minPt.score)}%)`;
        el.peakTimeVal.textContent = `${formatHour(maxPt.hour)} (${Math.round(maxPt.score)}%)`;
        el.spreadVal.textContent = `${spread.toFixed(1)} pts`;
        el.sweepSummary.hidden = false;

        const svg = el.sweepChart;
        const svgNS = 'http://www.w3.org/2000/svg';
        svg.innerHTML = '';
        el.sweepEmpty.hidden = true;
        svg.removeAttribute('hidden');
        svg.style.display = 'block';
        svg.setAttribute('viewBox', '0 0 640 210');
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

        const W = 640;
        const H = 210;
        const padL = 42;
        const padR = 22;
        const padT = 22;
        const padB = 34;
        const innerW = W - padL - padR;
        const innerH = H - padT - padB;

        const yMax = Math.max(60, Math.min(100, Math.ceil((maxPt.score + 10) / 10) * 10));
        const yMin = Math.max(0, Math.floor((minPt.score - 10) / 10) * 10);
        const yRange = Math.max(10, yMax - yMin);

        const xFor = (i) => padL + (i / (points.length - 1)) * innerW;
        const yFor = (val) => padT + innerH - ((val - yMin) / yRange) * innerH;

        // Gradient
        const defs = document.createElementNS(svgNS, 'defs');
        const grad = document.createElementNS(svgNS, 'linearGradient');
        grad.setAttribute('id', 'sweepGrad');
        grad.setAttribute('x1', '0'); grad.setAttribute('x2', '0');
        grad.setAttribute('y1', '0'); grad.setAttribute('y2', '1');
        const s1 = document.createElementNS(svgNS, 'stop');
        s1.setAttribute('offset', '0%'); s1.setAttribute('stop-color', '#2563eb'); s1.setAttribute('stop-opacity', '0.32');
        const s2 = document.createElementNS(svgNS, 'stop');
        s2.setAttribute('offset', '100%'); s2.setAttribute('stop-color', '#2563eb'); s2.setAttribute('stop-opacity', '0.02');
        grad.append(s1, s2);
        defs.appendChild(grad);
        svg.appendChild(defs);

        // Horizontal gridlines
        for (let step = 0; step <= 4; step += 1) {
            const val = yMin + (step / 4) * yRange;
            const y = yFor(val);
            const line = document.createElementNS(svgNS, 'line');
            line.setAttribute('x1', padL); line.setAttribute('x2', W - padR);
            line.setAttribute('y1', y); line.setAttribute('y2', y);
            line.setAttribute('stroke', 'currentColor'); line.setAttribute('stroke-opacity', '0.12');
            line.setAttribute('stroke-dasharray', step === 0 ? 'none' : '4 4');
            svg.appendChild(line);

            const lbl = document.createElementNS(svgNS, 'text');
            lbl.setAttribute('x', padL - 8); lbl.setAttribute('y', y + 4);
            lbl.setAttribute('text-anchor', 'end'); lbl.setAttribute('font-size', '11');
            lbl.setAttribute('fill', 'currentColor'); lbl.setAttribute('opacity', '0.6');
            lbl.textContent = `${Math.round(val)}%`;
            svg.appendChild(lbl);
        }

        const lineCoords = points.map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.score).toFixed(1)}`);
        const areaPath = document.createElementNS(svgNS, 'path');
        areaPath.setAttribute('d', `M${xFor(0)},${padT + innerH} L${lineCoords.join(' L')} L${xFor(points.length - 1)},${padT + innerH} Z`);
        areaPath.setAttribute('fill', 'url(#sweepGrad)');
        svg.appendChild(areaPath);

        const poly = document.createElementNS(svgNS, 'polyline');
        poly.setAttribute('fill', 'none');
        poly.setAttribute('stroke', '#2563eb');
        poly.setAttribute('stroke-width', '3');
        poly.setAttribute('stroke-linejoin', 'round');
        poly.setAttribute('stroke-linecap', 'round');
        poly.setAttribute('points', lineCoords.join(' '));
        svg.appendChild(poly);

        points.forEach((p, i) => {
            const cx = xFor(i);
            const cy = yFor(p.score);
            const tier = getRiskTier(p.score, p.severityClass);

            const xLabel = document.createElementNS(svgNS, 'text');
            xLabel.setAttribute('x', cx); xLabel.setAttribute('y', H - 10);
            xLabel.setAttribute('text-anchor', 'middle'); xLabel.setAttribute('font-size', '11');
            xLabel.setAttribute('fill', 'currentColor'); xLabel.setAttribute('opacity', '0.65');
            xLabel.textContent = `${String(p.hour).padStart(2, '0')}:00`;
            svg.appendChild(xLabel);

            const dot = document.createElementNS(svgNS, 'circle');
            dot.setAttribute('cx', cx); dot.setAttribute('cy', cy);
            dot.setAttribute('r', p.hour === minPt.hour || p.hour === maxPt.hour ? '6.5' : '5');
            dot.setAttribute('fill', tier.color);
            dot.setAttribute('stroke', '#ffffff');
            dot.setAttribute('stroke-width', '2');
            dot.style.cursor = 'pointer';

            dot.addEventListener('mouseenter', () => {
                const svgRect = svg.getBoundingClientRect();
                const contRect = el.sweepChartContainer.getBoundingClientRect();
                const px = (cx / W) * svgRect.width + (svgRect.left - contRect.left);
                const py = (cy / H) * svgRect.height + (svgRect.top - contRect.top);
                el.chartTooltip.textContent = `${formatHour(p.hour)} · ${p.score.toFixed(1)}% (${tier.label})`;
                el.chartTooltip.style.left = `${px}px`;
                el.chartTooltip.style.top = `${py}px`;
                el.chartTooltip.hidden = false;
            });
            dot.addEventListener('mouseleave', () => { el.chartTooltip.hidden = true; });
            dot.addEventListener('click', () => {
                el.hour.value = String(p.hour);
                syncRangeToInput(el.hour, el.hourRange);
                updateTimeContext();
                showToast(`Set hour to ${formatHour(p.hour)}.`);
            });
            svg.appendChild(dot);
        });
    }

    // ---- Comparison ----
    function pinCurrentScenario() {
        if (!state.lastResult || !state.lastScenario) return;
        const entry = {
            id: Date.now(),
            scenario: state.lastScenario,
            score: state.lastResult.risk_score,
            severityClass: state.lastResult.severity_class
        };
        state.compare.unshift(entry);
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

            const card = document.createElement('div');
            card.className = 'compare-item';

            const top = document.createElement('div');
            top.className = 'compare-top';
            const title = document.createElement('span');
            title.className = 'compare-title';
            title.textContent = `${s.weather} · ${formatHour(s.hour)} (${WEEKDAYS[s.weekday].slice(0, 3)})`;

            const scoreWrap = document.createElement('div');
            scoreWrap.className = 'compare-score-wrap';
            const scoreSpan = document.createElement('span');
            scoreSpan.textContent = `${Math.round(item.score)}%`;
            scoreSpan.style.color = tier.color;
            scoreWrap.appendChild(scoreSpan);

            if (idx < items.length - 1) {
                const delta = document.createElement('span');
                delta.className = `delta-badge ${diff > 0.5 ? 'delta-up' : diff < -0.5 ? 'delta-down' : 'delta-flat'}`;
                delta.textContent = `${diff >= 0 ? '+' : ''}${Math.round(diff)}`;
                scoreWrap.appendChild(delta);
            } else if (items.length > 1) {
                const base = document.createElement('span');
                base.className = 'delta-badge delta-flat';
                base.textContent = 'BASE';
                scoreWrap.appendChild(base);
            }

            top.append(title, scoreWrap);

            const meta = document.createElement('div');
            meta.className = 'compare-meta';
            const tempDisp = state.unit === 'metric' ? `${Math.round(fToC(s.tempF))}°C` : `${Math.round(s.tempF)}°F`;
            const visDisp = state.unit === 'metric' ? `${miToKm(s.visibilityMi).toFixed(1)} km` : `${s.visibilityMi} mi`;
            meta.textContent = `${tempDisp} · Vis ${visDisp} · ${MONTHS[s.month - 1].slice(0, 3)} · ${tier.label}`;

            const barBg = document.createElement('div');
            barBg.className = 'compare-bar-bg';
            const barFill = document.createElement('div');
            barFill.className = 'compare-bar-fill';
            barFill.style.width = `${clamp(item.score, 2, 100)}%`;
            barFill.style.background = tier.color;
            barBg.appendChild(barFill);

            const actions = document.createElement('div');
            actions.className = 'compare-actions';
            const loadBtn = document.createElement('button');
            loadBtn.type = 'button';
            loadBtn.className = 'link-btn';
            loadBtn.textContent = 'Load';
            loadBtn.addEventListener('click', () => {
                applyScenario(s);
                showToast('Scenario restored into form.');
            });
            const rmBtn = document.createElement('button');
            rmBtn.type = 'button';
            rmBtn.className = 'link-btn link-btn-danger';
            rmBtn.textContent = 'Remove';
            rmBtn.addEventListener('click', () => {
                state.compare = state.compare.filter((c) => c.id !== item.id);
                saveJson(STORAGE_COMPARE, state.compare);
                renderCompareList();
            });
            actions.append(loadBtn, rmBtn);

            card.append(top, meta, barBg, actions);
            el.compareList.appendChild(card);
        });
    }

    // ---- History & Export ----
    function addHistoryEntry(scenario, score, severityClass) {
        const entry = {
            id: Date.now(),
            timestamp: new Date().toISOString(),
            scenario,
            score: Number(score.toFixed(2)),
            severityClass: Number(severityClass)
        };
        state.history.unshift(entry);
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
            const s = item.scenario;
            const tier = getRiskTier(item.score, item.severityClass);
            const tr = document.createElement('tr');
            tr.title = 'Click to load these conditions into the form';

            const tTd = document.createElement('td');
            const d = new Date(item.timestamp);
            tTd.textContent = Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            const wTd = document.createElement('td');
            wTd.textContent = s.weather;

            const cTd = document.createElement('td');
            const tempDisp = state.unit === 'metric' ? `${Math.round(fToC(s.tempF))}°C` : `${Math.round(s.tempF)}°F`;
            const visDisp = state.unit === 'metric' ? `${miToKm(s.visibilityMi).toFixed(1)} km` : `${s.visibilityMi} mi`;
            cTd.textContent = `${tempDisp} · ${visDisp}`;

            const scTd = document.createElement('td');
            scTd.textContent = `${WEEKDAYS[s.weekday].slice(0, 3)} ${formatHour(s.hour)}`;

            const rTd = document.createElement('td');
            rTd.style.fontFamily = 'var(--font-mono)';
            rTd.style.fontWeight = '700';
            rTd.textContent = `${item.score.toFixed(1)}%`;

            const stTd = document.createElement('td');
            const badge = document.createElement('span');
            badge.className = 'mini-badge';
            badge.textContent = tier.label;
            badge.style.background = tier.badgeBg;
            badge.style.color = tier.badgeText;
            stTd.appendChild(badge);

            const actTd = document.createElement('td');
            const loadText = document.createElement('span');
            loadText.className = 'link-btn';
            loadText.textContent = 'Restore';
            actTd.appendChild(loadText);

            tr.addEventListener('click', () => {
                applyScenario(s);
                window.scrollTo({ top: 0, behavior: 'smooth' });
                showToast('Restored scenario from history.');
            });

            tr.append(tTd, wTd, cTd, scTd, rTd, stTd, actTd);
            el.historyBody.appendChild(tr);
        });
    }

    function exportHistoryCsv() {
        if (state.history.length === 0) return;
        const headers = ['Timestamp', 'Weather', 'Temp_F', 'Visibility_mi', 'Wind_mph', 'Humidity', 'Hour', 'Weekday', 'Month', 'Junction', 'Signal', 'Crossing', 'Stop', 'Risk_Score', 'Severity_Class'];
        const rows = state.history.map((h) => {
            const s = h.scenario;
            return [
                h.timestamp, `"${s.weather}"`, s.tempF, s.visibilityMi, s.windMph, s.humidity,
                s.hour, WEEKDAYS[s.weekday], MONTHS[s.month - 1],
                s.junction ? 1 : 0, s.signal ? 1 : 0, s.crossing ? 1 : 0, s.stop ? 1 : 0,
                h.score, h.severityClass
            ].join(',');
        });
        const csv = [headers.join(','), ...rows].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `traffic-risk-history-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('Exported prediction history CSV.');
    }

    async function copyText(text, successMsg) {
        try {
            await navigator.clipboard.writeText(text);
            showToast(successMsg);
        } catch {
            showToast('Clipboard blocked — copy manually from browser.');
        }
    }

    // ---- Shareable URL Params ----
    function buildShareUrl() {
        const s = readCanonicalScenario();
        const params = new URLSearchParams({
            weather: s.weather,
            temp: String(s.tempF),
            vis: String(s.visibilityMi),
            wind: String(s.windMph),
            hum: String(s.humidity),
            hour: String(s.hour),
            day: String(s.weekday),
            month: String(s.month),
            j: s.junction ? '1' : '0',
            sig: s.signal ? '1' : '0',
            cr: s.crossing ? '1' : '0',
            st: s.stop ? '1' : '0'
        });
        return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    }

    function loadScenarioFromUrl() {
        const q = new URLSearchParams(window.location.search);
        if (!q.has('weather') && !q.has('hour')) return false;
        const scenario = {
            ...DEFAULTS,
            weather: q.get('weather') || DEFAULTS.weather,
            tempF: clamp(parseFloat(q.get('temp')) || DEFAULTS.tempF, -60, 140),
            visibilityMi: clamp(parseFloat(q.get('vis')) || DEFAULTS.visibilityMi, 0, 50),
            windMph: clamp(parseFloat(q.get('wind')) || DEFAULTS.windMph, 0, 150),
            humidity: clamp(parseFloat(q.get('hum')) || DEFAULTS.humidity, 0, 100),
            hour: clamp(parseInt(q.get('hour'), 10) || DEFAULTS.hour, 0, 23),
            weekday: clamp(parseInt(q.get('day'), 10) || DEFAULTS.weekday, 0, 6),
            month: clamp(parseInt(q.get('month'), 10) || DEFAULTS.month, 1, 12),
            junction: q.get('j') === '1',
            signal: q.get('sig') === '1',
            crossing: q.get('cr') === '1',
            stop: q.get('st') === '1'
        };
        applyScenario(scenario);
        showToast('Loaded shared scenario from URL.');
        return true;
    }

    function randomizeScenario() {
        const weathers = ['Clear', 'Partly Cloudy', 'Overcast', 'Fog', 'Rain', 'Heavy Rain', 'Thunderstorm', 'Snow'];
        const w = weathers[Math.floor(Math.random() * weathers.length)];
        const tempF = w === 'Snow' ? Math.round(12 + Math.random() * 20) : Math.round(35 + Math.random() * 62);
        const visMi = ['Fog', 'Snow', 'Heavy Rain'].includes(w) ? Number((0.2 + Math.random() * 2.5).toFixed(1)) : Number((4 + Math.random() * 8).toFixed(1));
        const windMph = ['Thunderstorm', 'Snow'].includes(w) ? Math.round(12 + Math.random() * 28) : Math.round(2 + Math.random() * 14);
        const hum = ['Rain', 'Heavy Rain', 'Fog', 'Snow', 'Thunderstorm'].includes(w) ? Math.round(75 + Math.random() * 23) : Math.round(30 + Math.random() * 40);
        applyScenario({
            ...DEFAULTS,
            weather: w, tempF, visibilityMi: visMi, windMph, humidity: hum,
            hour: Math.floor(Math.random() * 24),
            weekday: Math.floor(Math.random() * 7),
            month: 1 + Math.floor(Math.random() * 12),
            junction: Math.random() > 0.5,
            signal: Math.random() > 0.6,
            crossing: Math.random() > 0.65,
            stop: Math.random() > 0.75
        });
        document.querySelectorAll('.chip[data-preset]').forEach((c) => c.classList.remove('active'));
        showToast(`Random scenario: ${w}`);
    }

    // ---- Wire Events ----
    function bindEvents() {
        el.riskForm.addEventListener('submit', analyzeRisk);
        el.retryBtn.addEventListener('click', analyzeRisk);
        el.apiHealthBtn.addEventListener('click', checkApiHealth);

        el.themeToggle.addEventListener('click', () => {
            applyTheme(state.theme === 'dark' ? 'light' : 'dark');
        });

        el.unitImperial.addEventListener('click', () => {
            if (state.unit !== 'imperial') {
                state.unit = 'imperial';
                applyUnitLabels(true);
                if (state.lastResult && state.lastScenario) {
                    el.analysisText.textContent = buildContextualAnalysis(state.lastScenario, state.lastResult.risk_score);
                }
                renderCompareList();
                renderHistory();
            }
        });
        el.unitMetric.addEventListener('click', () => {
            if (state.unit !== 'metric') {
                state.unit = 'metric';
                applyUnitLabels(true);
                if (state.lastResult && state.lastScenario) {
                    el.analysisText.textContent = buildContextualAnalysis(state.lastScenario, state.lastResult.risk_score);
                }
                renderCompareList();
                renderHistory();
            }
        });

        // Two-way slider sync
        [
            [el.temp, el.tempRange],
            [el.visibility, el.visibilityRange],
            [el.wind, el.windRange],
            [el.humidity, el.humidityRange],
            [el.hour, el.hourRange]
        ].forEach(([numInput, rangeInput]) => {
            rangeInput.addEventListener('input', () => {
                numInput.value = rangeInput.value;
                if (numInput === el.hour) updateTimeContext();
                validateForm();
            });
            numInput.addEventListener('input', () => {
                syncRangeToInput(numInput, rangeInput);
                if (numInput === el.hour) updateTimeContext();
                validateForm();
            });
        });

        // Presets
        document.querySelectorAll('.chip[data-preset]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const preset = PRESETS[btn.dataset.preset];
                if (!preset) return;
                document.querySelectorAll('.chip[data-preset]').forEach((c) => c.classList.remove('active'));
                btn.classList.add('active');
                applyScenario({ ...DEFAULTS, ...preset });
                showToast(`Preset loaded: ${preset.label}`);
            });
        });

        el.randomScenarioBtn.addEventListener('click', randomizeScenario);
        el.resetDefaultsBtn.addEventListener('click', () => {
            document.querySelectorAll('.chip[data-preset]').forEach((c) => c.classList.remove('active'));
            applyScenario(DEFAULTS);
            showToast('Reset to default conditions.');
        });

        el.compareBtn.addEventListener('click', pinCurrentScenario);
        el.shareBtn.addEventListener('click', () => copyText(buildShareUrl(), 'Shareable scenario link copied!'));
        el.runSweepBtn.addEventListener('click', run24HourSweep);

        el.clearCompareBtn.addEventListener('click', () => {
            state.compare = [];
            saveJson(STORAGE_COMPARE, state.compare);
            renderCompareList();
        });

        el.copyJsonBtn.addEventListener('click', () => {
            if (!state.lastPayload || !state.lastResult) return;
            const out = JSON.stringify({ request: state.lastPayload, response: state.lastResult }, null, 2);
            copyText(out, 'Prediction JSON copied!');
        });

        el.exportCsvBtn.addEventListener('click', exportHistoryCsv);
        el.clearHistoryBtn.addEventListener('click', () => {
            state.history = [];
            saveJson(STORAGE_HISTORY, state.history);
            renderHistory();
            showToast('History cleared.');
        });

        // Modal
        el.infoModalBtn.addEventListener('click', () => { el.infoModal.hidden = false; el.closeModalBtn.focus(); });
        el.closeModalBtn.addEventListener('click', () => { el.infoModal.hidden = true; el.infoModalBtn.focus(); });
        el.infoModal.addEventListener('click', (e) => {
            if (e.target === el.infoModal) el.infoModal.hidden = true;
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !el.infoModal.hidden) {
                el.infoModal.hidden = true;
                el.infoModalBtn.focus();
            }
        });
    }

    function init() {
        cacheElements();
        applyTheme(state.theme);
        applyUnitLabels(false);
        if (!loadScenarioFromUrl()) applyScenario(DEFAULTS);
        renderCompareList();
        renderHistory();
        bindEvents();
        checkApiHealth();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
