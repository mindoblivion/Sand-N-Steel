import React, { useContext, useEffect, useRef } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { WebGLHealthMonitor, WebGLHealthEvent } from '../../utils/webglDebugger';
import { WebGLReadyGuardContext } from './WebGLReadyGuard';

interface CanvasWebGLMonitorProps {
  sceneName: string;
  onHealthEvent?: (event: WebGLHealthEvent) => void;
}

/**
 * Inner R3F Canvas WebGL Monitor & Heartbeat
 * Placed inside <Canvas> to monitor GPU health, frame renders, and context loss events
 */
export const CanvasWebGLMonitor: React.FC<CanvasWebGLMonitorProps> = ({
  sceneName,
  onHealthEvent,
}) => {
  const { gl } = useThree();
  const guardHealthEvent = useContext(WebGLReadyGuardContext);
  const monitorRef = useRef<WebGLHealthMonitor | null>(null);

  useEffect(() => {
    if (!gl) return;

    const monitor = new WebGLHealthMonitor(gl, sceneName, (event) => {
      console.info(`[CanvasWebGLMonitor - ${sceneName}] Status: ${event.status} - ${event.message}`);
      const callbacks = [guardHealthEvent, onHealthEvent].filter(
        (callback): callback is (healthEvent: WebGLHealthEvent) => void => Boolean(callback)
      );
      callbacks.forEach((callback, index) => {
        if (callbacks.indexOf(callback) === index) callback(event);
      });
    });

    monitorRef.current = monitor;

    return () => {
      monitor.dispose();
      monitorRef.current = null;
    };
  }, [gl, sceneName, onHealthEvent, guardHealthEvent]);

  // Record active frame heartbeat on every rendered frame
  useFrame(() => {
    if (monitorRef.current) {
      monitorRef.current.recordFrame();
    }
  });

  return null;
};
