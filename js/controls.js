/**
 * Unified Desktop + Mobile Input Controller for PokéSky: Winged Odyssey.
 * Supports:
 *   1. Keyboard (WASD / Arrow Keys, Space/Shift Dash, E/K/Enter Special, P/Esc Pause)
 *   2. Phone Tilt / Rotation (DeviceOrientationEvent with iOS requestPermission,
 *      neutral-angle calibration, low-pass smoothing, orientation-aware axes)
 *   3. Virtual Joystick + tactile Dash & Special buttons (multi-touch safe)
 *   4. Direct Touch Drag on the sky canvas
 */

import { computeJoystickVector, computeTiltVector } from './rules.js';

export class InputController {
  constructor({
    canvas,
    joystickZone,
    joystickKnob,
    dashBtn,
    specialBtn,
    onDash,
    onSpecial,
    onPause,
    onToggleCamera,
    onStatusChange,
  }) {
    this.canvas = canvas;
    this.joystickZone = joystickZone;
    this.joystickKnob = joystickKnob;
    this.dashBtn = dashBtn;
    this.specialBtn = specialBtn;
    this.onDash = onDash || (() => {});
    this.onSpecial = onSpecial || (() => {});
    this.onPause = onPause || (() => {});
    this.onToggleCamera = onToggleCamera || (() => {});
    this.onStatusChange = onStatusChange || (() => {});

    this.keys = new Set();
    this.mode = 'auto'; // 'auto' | 'keyboard' | 'virtual' | 'tilt' | 'touch'
    this.isTouchDevice =
      'ontouchstart' in window || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0);

    // Virtual joystick state
    this.joyPointerId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.joyVec = { x: 0, y: 0 };
    this.joyMaxRadius = 46;

    // Direct touch drag state
    this.dragPointerId = null;
    this.dragTarget = null; // { x, y } in canvas CSS coordinates

    // Tilt / Rotation state
    this.tiltEnabled = false;
    this.tiltSupported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
    this.tiltHasReading = false;
    this.rawBeta = 45;
    this.rawGamma = 0;
    this.smoothBeta = 45;
    this.smoothGamma = 0;
    this.baseBeta = 45;
    this.baseGamma = 0;
    this.tiltSensitivity = 1.15;
    this.tiltNeedsCalibration = true;

    this._bindEvents();
  }

  getEffectiveMode() {
    if (this.mode !== 'auto') return this.mode;
    return this.isTouchDevice ? 'virtual' : 'keyboard';
  }

  setMode(mode) {
    this.mode = mode;
    this.clearTransientInputs();
    this.onStatusChange(this.getStatus());
  }

  setTiltSensitivity(value) {
    this.tiltSensitivity = Math.max(0.5, Math.min(2.2, Number(value) || 1.15));
  }

  getStatus() {
    return {
      mode: this.mode,
      effectiveMode: this.getEffectiveMode(),
      tiltEnabled: this.tiltEnabled,
      tiltSupported: this.tiltSupported,
      tiltHasReading: this.tiltHasReading,
      tiltSensitivity: this.tiltSensitivity,
      isTouchDevice: this.isTouchDevice,
    };
  }

  clearTransientInputs() {
    this.keys.clear();
    this.joyPointerId = null;
    this.joyVec = { x: 0, y: 0 };
    this.dragPointerId = null;
    this.dragTarget = null;
    this._resetKnobVisual();
  }

  async enableTilt() {
    if (!this.tiltSupported) {
      return { ok: false, reason: 'DeviceOrientation API is not supported on this device/browser.' };
    }
    try {
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function'
      ) {
        const permission = await DeviceOrientationEvent.requestPermission();
        if (permission !== 'granted') {
          return {
            ok: false,
            reason: 'Motion sensor permission was denied. Switched back to Virtual Pad.',
          };
        }
      }
      if (!this.tiltEnabled) {
        window.addEventListener('deviceorientation', this._handleOrientation, true);
      }
      this.tiltEnabled = true;
      this.tiltNeedsCalibration = true;
      this.mode = 'tilt';
      this.onStatusChange(this.getStatus());
      return { ok: true, reason: 'Tilt / Rotation control active! Hold phone comfortably to steer.' };
    } catch (err) {
      return {
        ok: false,
        reason: `Could not activate motion sensor (${err?.message || 'HTTPS required on iOS'}).`,
      };
    }
  }

  disableTilt() {
    if (this.tiltEnabled) {
      window.removeEventListener('deviceorientation', this._handleOrientation, true);
      this.tiltEnabled = false;
    }
    this.onStatusChange(this.getStatus());
  }

  calibrateTilt() {
    this.baseBeta = this.smoothBeta;
    this.baseGamma = this.smoothGamma;
    this.tiltNeedsCalibration = false;
  }

  _getScreenAngle() {
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
      return window.screen.orientation.angle;
    }
    if (typeof window.orientation === 'number') {
      return window.orientation;
    }
    return 0;
  }

  _handleOrientation = (event) => {
    if (event.beta === null && event.gamma === null) return;
    if (typeof event.beta === 'number') this.rawBeta = event.beta;
    if (typeof event.gamma === 'number') this.rawGamma = event.gamma;

    if (!this.tiltHasReading) {
      this.tiltHasReading = true;
      this.smoothBeta = this.rawBeta;
      this.smoothGamma = this.rawGamma;
      if (this.tiltNeedsCalibration) {
        this.baseBeta = this.rawBeta;
        this.baseGamma = this.rawGamma;
        this.tiltNeedsCalibration = false;
      }
      this.onStatusChange(this.getStatus());
    }
  };

  _resetKnobVisual() {
    if (this.joystickKnob) {
      this.joystickKnob.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const code = e.code;
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }

      if (code === 'KeyP' || code === 'Escape') {
        this.onPause();
        return;
      }

      if (!e.repeat) {
        if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
          this.onDash();
        } else if (code === 'KeyE' || code === 'KeyK' || code === 'Enter') {
          this.onSpecial();
        } else if (code === 'KeyV' || code === 'KeyC') {
          this.onToggleCamera();
        }
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.clearTransientInputs();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.clearTransientInputs();
        if (this.tiltEnabled) {
          window.removeEventListener('deviceorientation', this._handleOrientation, true);
        }
      } else if (this.tiltEnabled) {
        window.addEventListener('deviceorientation', this._handleOrientation, true);
      }
    });

    // Virtual Joystick pointer events
    if (this.joystickZone) {
      this.joystickZone.addEventListener('pointerdown', (e) => {
        if (this.joyPointerId !== null) return;
        e.preventDefault();
        this.joystickZone.setPointerCapture(e.pointerId);
        this.joyPointerId = e.pointerId;
        const rect = this.joystickZone.getBoundingClientRect();
        this.joyOrigin = {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        };
        this._updateJoystickFromPointer(e.clientX, e.clientY);
      });

      this.joystickZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.joyPointerId) return;
        e.preventDefault();
        this._updateJoystickFromPointer(e.clientX, e.clientY);
      });

      const endJoy = (e) => {
        if (e.pointerId !== this.joyPointerId) return;
        this.joyPointerId = null;
        this.joyVec = { x: 0, y: 0 };
        this._resetKnobVisual();
      };
      this.joystickZone.addEventListener('pointerup', endJoy);
      this.joystickZone.addEventListener('pointercancel', endJoy);
    }

    // Virtual Action Buttons (multi-touch friendly)
    if (this.dashBtn) {
      this.dashBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.onDash();
      });
    }
    if (this.specialBtn) {
      this.specialBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.onSpecial();
      });
    }

    // Direct Touch Drag on Canvas
    if (this.canvas) {
      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.getEffectiveMode() !== 'touch') return;
        if (this.dragPointerId !== null) return;
        this.dragPointerId = e.pointerId;
        const rect = this.canvas.getBoundingClientRect();
        this.dragTarget = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      });
      this.canvas.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.dragPointerId) return;
        const rect = this.canvas.getBoundingClientRect();
        this.dragTarget = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      });
      const endDrag = (e) => {
        if (e.pointerId !== this.dragPointerId) return;
        this.dragPointerId = null;
        this.dragTarget = null;
      };
      this.canvas.addEventListener('pointerup', endDrag);
      this.canvas.addEventListener('pointercancel', endDrag);
    }
  }

  _updateJoystickFromPointer(clientX, clientY) {
    const dx = clientX - this.joyOrigin.x;
    const dy = clientY - this.joyOrigin.y;
    const vec = computeJoystickVector(dx, dy, this.joyMaxRadius, 0.1);
    this.joyVec = { x: vec.x, y: vec.y };

    if (this.joystickKnob) {
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, this.joyMaxRadius);
      const angle = Math.atan2(dy, dx);
      const kx = dist > 0 ? Math.cos(angle) * clamped : 0;
      const ky = dist > 0 ? Math.sin(angle) * clamped : 0;
      this.joystickKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0px)`;
    }
  }

  /**
   * Returns normalized steering vector { x, y } in [-1, 1] for the current frame.
   */
  sampleMovement(playerPos) {
    // 1. Keyboard always works seamlessly when pressed
    let kx = 0;
    let ky = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) kx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) kx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) ky -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) ky += 1;
    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      return { x: kx / len, y: ky / len };
    }

    const effective = this.getEffectiveMode();

    // 2. Phone Tilt / Rotation
    if (effective === 'tilt' && this.tiltEnabled && this.tiltHasReading) {
      const smoothing = 0.22;
      this.smoothBeta += (this.rawBeta - this.smoothBeta) * smoothing;
      this.smoothGamma += (this.rawGamma - this.smoothGamma) * smoothing;
      return computeTiltVector({
        beta: this.smoothBeta,
        gamma: this.smoothGamma,
        baseBeta: this.baseBeta,
        baseGamma: this.baseGamma,
        sensitivity: this.tiltSensitivity,
        deadzone: 3.5,
        screenAngle: this._getScreenAngle(),
      });
    }

    // 3. Direct Touch Drag
    if (effective === 'touch' && this.dragTarget && playerPos) {
      const dx = this.dragTarget.x - playerPos.x;
      const dy = this.dragTarget.y - playerPos.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) return { x: 0, y: 0 };
      const strength = Math.min(1, dist / 64);
      return { x: (dx / dist) * strength, y: (dy / dist) * strength };
    }

    // 4. Virtual Joystick
    if (this.joyVec.x !== 0 || this.joyVec.y !== 0) {
      return { x: this.joyVec.x, y: this.joyVec.y };
    }

    return { x: 0, y: 0 };
  }
}
