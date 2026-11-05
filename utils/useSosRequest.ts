import { useCallback, useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import api from './api';
import { isClosedSos, readSosReceipt, sosDeadline, SosCoordinates, SosReceipt, validSosCoordinates } from './sos';

type Phase = 'ready' | 'locating' | 'submitting' | 'checking' | 'recorded' | 'error';
const uncertainMessage = 'Could not confirm whether the server recorded your request. Check the server receipt or retry. Retrying returns an existing active record without changing its original location or time.';

export default function useSosRequest() {
  const [phase, setPhase] = useState<Phase>('ready');
  const [receipt, setReceipt] = useState<SosReceipt | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [locationDenied, setLocationDenied] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const state = useRef({ active: true, generation: 0, busy: false, cancelling: false, uncertain: false,
    receipt: null as SosReceipt | null,
    pending: null as SosCoordinates | null, controller: null as AbortController | null });

  useEffect(() => {
    state.current.active = true;
    return () => {
      state.current.active = false;
      state.current.generation++;
      state.current.controller?.abort(); // Stops local waiting; cannot withdraw a server write.
    };
  }, []);

  const send = useCallback(async () => {
    const current = state.current;
    if (!current.active || current.busy || current.receipt) return;
    current.busy = true;
    const generation = ++current.generation;
    const active = () => current.active && generation === current.generation;
    let requestStarted = false;
    setErrorMessage('');
    setLocationDenied(false);
    setPhase(current.pending ? 'submitting' : 'locating');
    try {
      if (!current.pending) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!active()) return;
        if (permission.status !== 'granted') {
          setLocationDenied(true);
          setErrorMessage('Location permission is required. No SOS request was submitted.');
          setPhase('error');
          return;
        }
        const location = await sosDeadline(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 15_000);
        if (!active()) return;
        if (!validSosCoordinates(location.coords)) throw new Error('Invalid current location');
        current.pending = { latitude: location.coords.latitude, longitude: location.coords.longitude };
      }
      if (!active()) return;
      setPhase('submitting');
      const controller = new AbortController();
      current.controller = controller;
      requestStarted = true;
      const response = await sosDeadline(api.post('sosAlerts/sos', current.pending,
        { timeout: 15_000, signal: controller.signal }), 15_000, () => controller.abort());
      if (!active()) return;
      if (response.data?.success !== true) throw new Error('Unconfirmed SOS request');
      const saved = readSosReceipt(response.data.data);
      current.receipt = saved;
      current.uncertain = false;
      setUncertain(false);
      setReceipt(saved);
      setPhase('recorded');
    } catch {
      if (!active()) return;
      if (requestStarted) {
        current.uncertain = true;
        setUncertain(true);
      }
      setErrorMessage(current.uncertain ? uncertainMessage
        : 'Could not get your current location. No SOS request was submitted. Check location services and try again.');
      setPhase('error');
    } finally { if (active()) current.busy = false; }
  }, []);

  const checkReceipt = useCallback(async () => {
    const current = state.current;
    if (!current.active || current.busy) return;
    current.busy = true;
    const generation = ++current.generation;
    const active = () => current.active && generation === current.generation;
    const controller = new AbortController();
    current.controller = controller;
    const alertId = current.receipt?.id;
    if (!alertId) {
      setPhase('checking');
      setErrorMessage('');
    }
    try {
      const path = alertId ? `sosAlerts/current?alertId=${encodeURIComponent(alertId)}` : 'sosAlerts/current';
      const response = await sosDeadline(api.get(path, { timeout: 15_000, signal: controller.signal }),
        15_000, () => controller.abort());
      if (!active()) return;
      if (response.data?.success !== true || !response.data.data || !('receipt' in response.data.data)) throw new Error('Invalid receipt lookup');
      if (response.data.data.receipt === null) {
        if (!alertId) {
          setErrorMessage(current.uncertain
            ? 'No active receipt is visible yet. An earlier submission may still be processing. Check again or retry; this check did not cancel it.'
            : 'No active SOS record was found. This check did not submit a request.');
          setPhase('error');
        }
        return;
      }
      const saved = readSosReceipt(response.data.data.receipt);
      if (alertId && saved.id !== alertId) throw new Error('Receipt does not match the incident');
      current.receipt = saved;
      current.uncertain = false;
      setUncertain(false);
      setReceipt(saved);
      if (isClosedSos(saved)) setErrorMessage('');
      setPhase('recorded');
    } catch {
      if (!active()) return;
      if (!alertId) {
        setErrorMessage(current.uncertain ? uncertainMessage
          : 'Could not check the server receipt. This check did not submit a request. Please try again.');
        setPhase('error');
      }
    } finally { if (active()) current.busy = false; }
  }, []);

  const cancelAlert = useCallback(async (alertId: string) => {
    const current = state.current;
    if (!current.active || current.cancelling || current.receipt?.id !== alertId || isClosedSos(current.receipt)) return;
    const generation = ++current.generation;
    const active = () => current.active && generation === current.generation;
    current.controller?.abort(); // A confirmation takes priority over an in-flight status check.
    const controller = new AbortController();
    current.controller = controller;
    current.busy = true;
    current.cancelling = true;
    setCancelling(true);
    setErrorMessage('');
    try {
      const response = await sosDeadline(api.post('sosAlerts/cancel', { alertId },
        { timeout: 15_000, signal: controller.signal }), 15_000, () => controller.abort());
      if (!active()) return;
      const alert = response.data?.data?.alert;
      if (response.data?.success !== true || alert?.id !== alertId || alert.status !== 'CANCELLED') {
        throw new Error('Unconfirmed cancellation');
      }
      const saved: SosReceipt = { ...current.receipt, alertStatus: 'CANCELLED' };
      current.receipt = saved;
      current.pending = null;
      setReceipt(saved);
    } catch {
      if (active()) setErrorMessage('Cancellation could not be confirmed. The incident status will be checked again.');
    } finally {
      if (active()) {
        current.busy = false;
        current.cancelling = false;
        setCancelling(false);
      }
    }
  }, []);

  const resetClosedReceipt = useCallback(() => {
    const current = state.current;
    if (!current.active || !isClosedSos(current.receipt)) return;
    current.receipt = null;
    current.pending = null;
    setReceipt(null);
    setErrorMessage('');
    setPhase('ready');
  }, []);

  const tracking = phase === 'recorded' && !isClosedSos(receipt);
  useEffect(() => {
    if (!tracking) return;
    const runner = typeof globalThis.setInterval === 'function' ? globalThis.setInterval : null;
    if (!runner) return;
    const interval = runner(() => {
      void checkReceipt();
    }, 5000);
    return () => {
      if (typeof globalThis.clearInterval === 'function') globalThis.clearInterval(interval);
    };
  }, [tracking, checkReceipt]);

  return { phase, receipt, errorMessage, locationDenied, uncertain, send, checkReceipt, cancelAlert, cancelling, resetClosedReceipt };
}
