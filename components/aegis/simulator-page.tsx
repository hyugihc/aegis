"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Check,
  Copy,
  Database,
  FlaskConical,
  LogIn,
  Sparkles,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { usePortfolioContext } from "@/context/portfolio-context";
import {
  emptySimulatorSettings,
  type SimulatorFxMode,
  type SimulatorMilestoneConfig,
  type SimulatorPresetConfig,
  type SimulatorRebalanceMode,
} from "@/lib/portfolio";
import {
  ASSETS,
  INFLATION_RATES,
  PRESETS,
  SCENARIOS,
  emptyWeights,
  type AssetKey,
  type BtcScenarioId,
  type Preset,
  type ScenarioId,
  type WeightMap,
} from "./simulator/simulator-data";
import {
  buildWeightsFromSnapshot,
  calcFireMilestones,
  calcPortfolioHealth,
  calcPureSeries,
  calcRetirementDrawdown,
  calcScenarioSeries,
  cleanWeightsRecord,
  fmtCurrency,
  getInflationCagr,
  getInflationFactor,
  getMetrics,
  getReturnsCagr,
  getScenarioInflationRates,
  getScenarioReturns,
  getSeriesMaxDrawdown,
  realValue,
  runHistoricalStressTests,
  runMonteCarloSimulation,
  totalInvested,
  weightsEqual,
} from "./simulator/simulator-engine";
import { ControlDeck, type ControlTab } from "./simulator/ControlDeck";
import { HeroKpiStrip } from "./simulator/HeroKpiStrip";
import { SimulatorCharts, type ChartViewMode } from "./simulator/SimulatorCharts";
import { ProLabModules } from "./simulator/ProLabModules";
import { MaximizedChartModal, ReturnsModal, WeightsModal } from "./simulator/SimulatorModals";
import { GlossaryModal } from "./simulator/SimulatorPrimitives";

const DEFAULT_SCENARIO_INFLATION: Record<ScenarioId, number> = {
  normal: Math.round(getInflationCagr(INFLATION_RATES.normal) * 10) / 10,
  goldilocks: Math.round(getInflationCagr(INFLATION_RATES.goldilocks) * 10) / 10,
  aiboom: Math.round(getInflationCagr(INFLATION_RATES.aiboom) * 10) / 10,
  mild: Math.round(getInflationCagr(INFLATION_RATES.mild) * 10) / 10,
  stagflasi: Math.round(getInflationCagr(INFLATION_RATES.stagflasi) * 10) / 10,
  oilshock: Math.round(getInflationCagr(INFLATION_RATES.oilshock) * 10) / 10,
  dalio: Math.round(getInflationCagr(INFLATION_RATES.dalio) * 10) / 10,
};

const EMPTY_CUSTOM_RETURNS: Record<ScenarioId, Partial<WeightMap>> = {
  normal: {},
  mild: {},
  dalio: {},
  goldilocks: {},
  stagflasi: {},
  oilshock: {},
  aiboom: {},
};

export function SimulatorPage() {
  const { data, setData, user, privacyMode } = usePortfolioContext();
  const isLoggedIn = Boolean(user);
  const displayCurrency = (value: number) => (privacyMode ? "Rp ****" : fmtCurrency(value));

  const savedSimulator = useMemo(
    () => data.settings?.simulator ?? emptySimulatorSettings(),
    [data.settings?.simulator],
  );

  const allPresets = useMemo<Preset[]>(() => {
    const builtIn = PRESETS.map((p) => {
      const override = savedSimulator.presetOverrides?.[p.id];
      if (override && Object.keys(override).length > 0) {
        return { ...p, weights: override, isCustomized: true };
      }
      return p;
    });
    const custom: Preset[] = (savedSimulator.customPresets ?? []).map((cp) => ({
      id: cp.id,
      label: cp.label,
      desc: cp.desc || "Preset portofolio tersimpan Anda",
      color: cp.color || "#38BDF8",
      category: "Kustom Saya",
      weights: cp.weights,
      isCustom: true,
    }));
    return [...builtIn, ...custom];
  }, [savedSimulator.customPresets, savedSimulator.presetOverrides]);

  const sortedSnapshots = useMemo(
    () => [...(data.snapshots ?? [])].sort((a, b) => b.date.localeCompare(a.date)),
    [data.snapshots],
  );

  // Core UI State
  const [isProMode, setIsProMode] = useState(false);
  const [controlTab, setControlTab] = useState<ControlTab>("portfolio");
  const [mode, setMode] = useState<ChartViewMode>("portfolio");
  const [unitMode, setUnitMode] = useState<"nominal" | "multiplier">("nominal");
  const [showMonteCarlo, setShowMonteCarlo] = useState(true);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Portfolio & Preset State
  const [weights, setWeights] = useState<WeightMap>(() => ({ ...emptyWeights(), ...PRESETS[0].weights }) as WeightMap);
  const [activePreset, setActivePreset] = useState<string>("aegis_a");
  const [editingPresetId, setEditingPresetId] = useState<string>("aegis_a");
  const [isCreatingPreset, setIsCreatingPreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [presetSaveNotice, setPresetSaveNotice] = useState("");

  // Snapshot Pull State
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string>("");
  const [isSnapshotPopoverOpen, setIsSnapshotPopoverOpen] = useState(false);
  const [pulledSnapshotInfo, setPulledSnapshotInfo] = useState<{
    date: string;
    initMillions: number;
    hasMappedWeights: boolean;
  } | null>(null);

  // Capital & Milestones State
  const [init, setInit] = useState(1000);
  const [monthly, setMonthly] = useState(7);
  const [stepUp, setStepUp] = useState(5);
  const [milestones, setMilestones] = useState<SimulatorMilestoneConfig[]>([]);
  const [capitalSaveNotice, setCapitalSaveNotice] = useState("");
  const [proSettingsNotice, setProSettingsNotice] = useState("");

  // Macro & Pro Engine State
  const [scenario, setScenario] = useState<ScenarioId>("normal");
  const [btcScenario, setBtcScenario] = useState<BtcScenarioId>("base");
  const [crisisOnsetYear, setCrisisOnsetYear] = useState<number>(3);
  const [rebalanceMode, setRebalanceMode] = useState<SimulatorRebalanceMode>("annual");
  const [fxMode, setFxMode] = useState<SimulatorFxMode>("flat");
  const [scenarioInflation, setScenarioInflation] = useState<Record<ScenarioId, number>>(DEFAULT_SCENARIO_INFLATION);
  const [customReturns, setCustomReturns] = useState<Record<ScenarioId, Partial<WeightMap>>>(() => ({
    ...EMPTY_CUSTOM_RETURNS,
  }));
  const [scenarioSaveNotice, setScenarioSaveNotice] = useState("");

  // FIRE State
  const [fireTarget, setFireTarget] = useState(20);
  const [withdrawalRate, setWithdrawalRate] = useState(4);
  const [fireSaveNotice, setFireSaveNotice] = useState("");
  const [selectedHorizon, setSelectedHorizon] = useState<number | null>(null);
  const [chartHorizon, setChartHorizon] = useState<number>(30);

  // Modals State
  const [isWeightsModalOpen, setIsWeightsModalOpen] = useState(false);
  const [isReturnsModalOpen, setIsReturnsModalOpen] = useState(false);
  const [selectedScenarioForEdit, setSelectedScenarioForEdit] = useState<ScenarioId>("normal");
  const [isChartMaximized, setIsChartMaximized] = useState(false);
  const [isGlossaryOpen, setIsGlossaryOpen] = useState(false);
  const [maximizedHorizon, setMaximizedHorizon] = useState<number>(20);
  const [isLogScale, setIsLogScale] = useState(false);
  const [showTargetLine, setShowTargetLine] = useState(true);

  // Hydrate persisted simulator settings whenever Firestore / localStorage loads
  const lastHydratedSimRef = useRef<string>("");
  useEffect(() => {
    const simSignature = `${user?.uid ?? "anon"}:${JSON.stringify(savedSimulator)}`;
    if (lastHydratedSimRef.current === simSignature) return;
    lastHydratedSimRef.current = simSignature;

    const timer = window.setTimeout(() => {
      const nextInflation: Record<ScenarioId, number> = { ...DEFAULT_SCENARIO_INFLATION };
      (Object.keys(DEFAULT_SCENARIO_INFLATION) as ScenarioId[]).forEach((sid) => {
        const savedInf = savedSimulator.scenarioInflation?.[sid];
        if (savedInf !== undefined && Number.isFinite(savedInf)) nextInflation[sid] = savedInf;
      });
      setScenarioInflation(nextInflation);

      const nextReturns: Record<ScenarioId, Partial<WeightMap>> = {
        normal: {},
        mild: {},
        dalio: {},
        goldilocks: {},
        stagflasi: {},
        oilshock: {},
        aiboom: {},
      };
      (Object.keys(EMPTY_CUSTOM_RETURNS) as ScenarioId[]).forEach((sid) => {
        const savedRet = savedSimulator.scenarioReturns?.[sid];
        if (savedRet && typeof savedRet === "object") nextReturns[sid] = { ...savedRet };
      });
      setCustomReturns(nextReturns);

      if (savedSimulator.capital) {
        setInit(savedSimulator.capital.init);
        setMonthly(savedSimulator.capital.monthly);
        setStepUp(savedSimulator.capital.stepUp);
      }
      if (savedSimulator.fire) {
        setFireTarget(savedSimulator.fire.fireTarget);
        setWithdrawalRate(savedSimulator.fire.withdrawalRate);
      }
      if (savedSimulator.rebalanceMode) setRebalanceMode(savedSimulator.rebalanceMode);
      if (savedSimulator.fxMode) setFxMode(savedSimulator.fxMode);
      if (savedSimulator.milestones) setMilestones(savedSimulator.milestones);

      const activeOrDefault = allPresets.find((p) => p.id === editingPresetId) ?? allPresets[0];
      if (activeOrDefault && activePreset) {
        setWeights({ ...emptyWeights(), ...activeOrDefault.weights } as WeightMap);
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [user?.uid, savedSimulator, allPresets, editingPresetId, activePreset]);

  const effectiveSnapshotId = useMemo(() => {
    if (sortedSnapshots.length === 0) return "";
    if (selectedSnapshotId && sortedSnapshots.some((s) => s.id === selectedSnapshotId)) {
      return selectedSnapshotId;
    }
    return sortedSnapshots[0].id;
  }, [sortedSnapshots, selectedSnapshotId]);

  // Derived Inflation & Weights Checks
  const customInflation = scenarioInflation[scenario];
  const activeInflationRates = useMemo(
    () => getScenarioInflationRates(scenario, crisisOnsetYear, 51, customInflation),
    [scenario, crisisOnsetYear, customInflation],
  );
  const inflation = Math.round(getInflationCagr(activeInflationRates.slice(0, 20)) * 10) / 10;

  const total = ASSETS.reduce((s, a) => s + (Number(weights[a.key]) || 0), 0);
  const isValid = Math.abs(total - 100) < 0.5;
  const sc = SCENARIOS[scenario];
  const activeCustomReturns = customReturns[scenario];

  const editingPresetObj = useMemo(
    () => allPresets.find((p) => p.id === editingPresetId) ?? null,
    [allPresets, editingPresetId],
  );
  const isPresetDirty = useMemo(
    () => (editingPresetObj ? !weightsEqual(weights, editingPresetObj.weights) : false),
    [weights, editingPresetObj],
  );

  // Dirty & Customized Checks for Capital / FIRE / Scenario / Pro Engine
  const isCapitalDirty = useMemo(() => {
    const saved = savedSimulator.capital ?? { init: 1000, monthly: 7, stepUp: 5 };
    return (
      Math.abs(init - saved.init) > 0.001 ||
      Math.abs(monthly - saved.monthly) > 0.001 ||
      Math.abs(stepUp - saved.stepUp) > 0.001
    );
  }, [init, monthly, stepUp, savedSimulator.capital]);

  const isCapitalCustomized = useMemo(() => {
    const saved = savedSimulator.capital;
    const hasSaved = Boolean(saved && (Math.abs(saved.init - 1000) > 0.001 || Math.abs(saved.monthly - 7) > 0.001 || Math.abs(saved.stepUp - 5) > 0.001));
    const hasLocal = Math.abs(init - 1000) > 0.001 || Math.abs(monthly - 7) > 0.001 || Math.abs(stepUp - 5) > 0.001;
    return hasSaved || hasLocal;
  }, [savedSimulator.capital, init, monthly, stepUp]);

  const isFireDirty = useMemo(() => {
    const saved = savedSimulator.fire ?? { fireTarget: 20, withdrawalRate: 4 };
    return Math.abs(fireTarget - saved.fireTarget) > 0.001 || Math.abs(withdrawalRate - saved.withdrawalRate) > 0.001;
  }, [fireTarget, withdrawalRate, savedSimulator.fire]);

  const isFireCustomized = useMemo(() => {
    const saved = savedSimulator.fire;
    const hasSaved = Boolean(saved && (Math.abs(saved.fireTarget - 20) > 0.001 || Math.abs(saved.withdrawalRate - 4) > 0.001));
    const hasLocal = Math.abs(fireTarget - 20) > 0.001 || Math.abs(withdrawalRate - 4) > 0.001;
    return hasSaved || hasLocal;
  }, [savedSimulator.fire, fireTarget, withdrawalRate]);

  const areMilestonesDirty = useMemo(
    () => JSON.stringify(milestones) !== JSON.stringify(savedSimulator.milestones ?? []),
    [milestones, savedSimulator.milestones],
  );

  const isProEngineDirty = useMemo(
    () =>
      rebalanceMode !== (savedSimulator.rebalanceMode ?? "annual") ||
      fxMode !== (savedSimulator.fxMode ?? "flat") ||
      areMilestonesDirty,
    [rebalanceMode, fxMode, savedSimulator.rebalanceMode, savedSimulator.fxMode, areMilestonesDirty],
  );

  const isScenarioDirty = (scen: ScenarioId) => {
    const savedRet = savedSimulator.scenarioReturns?.[scen] ?? {};
    const curRet = customReturns[scen] ?? {};
    const retChanged = ASSETS.some((a) => {
      const curVal = curRet[a.key];
      const savedVal = savedRet[a.key];
      const normCur = curVal !== undefined && Number.isFinite(Number(curVal)) ? Number(curVal) : undefined;
      const normSaved = savedVal !== undefined && Number.isFinite(Number(savedVal)) ? Number(savedVal) : undefined;
      return normCur !== normSaved;
    });
    const savedInf = savedSimulator.scenarioInflation?.[scen] ?? DEFAULT_SCENARIO_INFLATION[scen];
    const curInf = scenarioInflation[scen] ?? DEFAULT_SCENARIO_INFLATION[scen];
    return retChanged || Math.abs(curInf - savedInf) > 0.001;
  };

  const hasSavedScenarioOverride = (scen: ScenarioId) => {
    const savedRet = savedSimulator.scenarioReturns?.[scen];
    const savedInf = savedSimulator.scenarioInflation?.[scen];
    return Boolean(
      (savedRet && Object.keys(savedRet).length > 0) ||
      (savedInf !== undefined && Math.abs(savedInf - DEFAULT_SCENARIO_INFLATION[scen]) > 0.001),
    );
  };

  // Handlers
  const setW = (key: AssetKey, val: string) => {
    const n = Math.max(0, Math.min(100, Number(val) || 0));
    setWeights((prev) => ({ ...prev, [key]: n }));
    setActivePreset("");
    setPresetSaveNotice("");
  };

  const applyPreset = (p: Preset) => {
    setWeights({ ...emptyWeights(), ...p.weights } as WeightMap);
    setActivePreset(p.id);
    setEditingPresetId(p.id);
    setPresetSaveNotice("");
  };

  const handleNormalize = () => {
    if (total === 0) return;
    const keys = ASSETS.map((a) => a.key);
    const nw: WeightMap = emptyWeights();
    let rem = 100;
    keys.forEach((k, i) => {
      if (i === keys.length - 1) nw[k] = Math.max(0, rem);
      else {
        const v = Math.round(((weights[k] || 0) / total) * 100);
        nw[k] = v;
        rem -= v;
      }
    });
    setWeights(nw);
    setActivePreset("");
    setPresetSaveNotice("");
  };

  const handlePullFromSnapshot = () => {
    const snap = sortedSnapshots.find((s) => s.id === effectiveSnapshotId) ?? sortedSnapshots[0];
    if (!snap) return;
    const nextInit = Math.max(0, Math.round((snap.totalValue / 1_000_000) * 10) / 10);
    const nextWeights = buildWeightsFromSnapshot(data, snap);
    setInit(nextInit);
    const hasMappedWeights = Object.values(nextWeights).some((v) => v > 0);
    if (hasMappedWeights) {
      setWeights(nextWeights);
      setActivePreset("");
    }
    setPulledSnapshotInfo({ date: snap.date, initMillions: nextInit, hasMappedWeights });
    setIsSnapshotPopoverOpen(false);
  };

  const handleSaveCapital = () => {
    if (!isLoggedIn) return;
    setData((prev) => {
      const currentSim = prev.settings?.simulator ?? emptySimulatorSettings();
      return {
        ...prev,
        settings: {
          ...prev.settings,
          simulator: {
            ...currentSim,
            capital: {
              init: Math.max(0, Number(init) || 0),
              monthly: Math.max(0, Number(monthly) || 0),
              stepUp: Math.max(0, Number(stepUp) || 0),
            },
          },
        },
      };
    });
    setCapitalSaveNotice("Modal & tabungan tersimpan.");
  };

  const handleResetCapital = () => {
    setInit(1000);
    setMonthly(7);
    setStepUp(5);
    if (isLoggedIn) {
      setData((prev) => {
        const currentSim = prev.settings?.simulator ?? emptySimulatorSettings();
        const nextSim = { ...currentSim };
        delete nextSim.capital;
        return { ...prev, settings: { ...prev.settings, simulator: nextSim } };
      });
    }
    setCapitalSaveNotice("Modal & tabungan dikembalikan ke default.");
  };

  const handleSaveFire = () => {
    if (!isLoggedIn) return;
    setData((prev) => {
      const currentSim = prev.settings?.simulator ?? emptySimulatorSettings();
      return {
        ...prev,
        settings: {
          ...prev.settings,
          simulator: {
            ...currentSim,
            fire: {
              fireTarget: Math.max(0, Number(fireTarget) || 0),
              withdrawalRate: Math.max(0.1, Number(withdrawalRate) || 4),
            },
          },
        },
      };
    });
    setFireSaveNotice("Pengaturan FIRE tersimpan.");
  };

  const handleResetFire = () => {
    setFireTarget(20);
    setWithdrawalRate(4);
    if (isLoggedIn) {
      setData((prev) => {
        const currentSim = prev.settings?.simulator ?? emptySimulatorSettings();
        const nextSim = { ...currentSim };
        delete nextSim.fire;
        return { ...prev, settings: { ...prev.settings, simulator: nextSim } };
      });
    }
    setFireSaveNotice("Pengaturan FIRE dikembalikan ke default.");
  };

  const handleSaveProSettings = () => {
    if (!isLoggedIn) return;
    setData((prev) => {
      const currentSim = prev.settings?.simulator ?? emptySimulatorSettings();
      return {
        ...prev,
        settings: {
          ...prev.settings,
          simulator: {
            ...currentSim,
            rebalanceMode,
            fxMode,
            milestones,
          },
        },
      };
    });
    setProSettingsNotice("Strategi & kejadian finansial tersimpan.");
  };

  const handleSavePresetEdits = () => {
    if (!isLoggedIn || !editingPresetObj) return;
    const cleaned = cleanWeightsRecord(weights);
    setData((prev) => {
      const currentSim = prev.settings?.simulator ?? emptySimulatorSettings();
      if (editingPresetObj.isCustom) {
        return {
          ...prev,
          settings: {
            ...prev.settings,
            simulator: {
              ...currentSim,
              customPresets: currentSim.customPresets.map((cp) =>
                cp.id === editingPresetObj.id ? { ...cp, weights: cleaned } : cp,
              ),
            },
          },
        };
      }
      return {
        ...prev,
        settings: {
          ...prev.settings,
          simulator: {
            ...currentSim,
            presetOverrides: { ...currentSim.presetOverrides, [editingPresetObj.id]: cleaned },
          },
        },
      };
    });
    setActivePreset(editingPresetObj.id);
    setPresetSaveNotice(`Perubahan preset "${editingPresetObj.label.split(" - ")[0]}" tersimpan.`);
  };

  const handleResetPresetOverride = (presetId: string) => {
    if (!isLoggedIn) return;
    const basePreset = PRESETS.find((p) => p.id === presetId);
    if (!basePreset) return;
    setData((prev) => {
      const currentSim = prev.settings?.simulator ?? emptySimulatorSettings();
      const nextOverrides = { ...currentSim.presetOverrides };
      delete nextOverrides[presetId];
      return {
        ...prev,
        settings: { ...prev.settings, simulator: { ...currentSim, presetOverrides: nextOverrides } },
      };
    });
    setWeights({ ...emptyWeights(), ...basePreset.weights } as WeightMap);
    setActivePreset(basePreset.id);
    setEditingPresetId(basePreset.id);
    setPresetSaveNotice(`Preset "${basePreset.label.split(" - ")[0]}" dikembalikan ke default.`);
  };

  const handleSaveAsNewPreset = () => {
    if (!isLoggedIn) return;
    const label = newPresetName.trim();
    if (!label) return;
    const id = `custom_${Date.now()}`;
    const newPreset: SimulatorPresetConfig = {
      id,
      label,
      desc: "Preset kustom tersimpan",
      color: "#38BDF8",
      weights: cleanWeightsRecord(weights),
    };
    setData((prev) => {
      const currentSim = prev.settings?.simulator ?? emptySimulatorSettings();
      return {
        ...prev,
        settings: {
          ...prev.settings,
          simulator: { ...currentSim, customPresets: [...currentSim.customPresets, newPreset] },
        },
      };
    });
    setActivePreset(id);
    setEditingPresetId(id);
    setNewPresetName("");
    setIsCreatingPreset(false);
    setPresetSaveNotice(`Preset baru "${label}" tersimpan.`);
  };

  const handleDeleteCustomPreset = (presetId: string) => {
    if (!isLoggedIn) return;
    setData((prev) => {
      const currentSim = prev.settings?.simulator ?? emptySimulatorSettings();
      return {
        ...prev,
        settings: {
          ...prev.settings,
          simulator: {
            ...currentSim,
            customPresets: currentSim.customPresets.filter((cp) => cp.id !== presetId),
          },
        },
      };
    });
    if (editingPresetId === presetId) {
      setEditingPresetId(PRESETS[0].id);
      setActivePreset("");
    }
    setPresetSaveNotice("Preset kustom dihapus.");
  };

  const handleSaveScenarioEdits = (scen: ScenarioId) => {
    if (!isLoggedIn) return;
    const cleanedReturns: Record<string, number> = {};
    for (const [k, v] of Object.entries(customReturns[scen] ?? {})) {
      if (v !== undefined && Number.isFinite(Number(v))) cleanedReturns[k] = Number(v);
    }
    const infVal = scenarioInflation[scen];
    setData((prev) => {
      const currentSim = prev.settings?.simulator ?? emptySimulatorSettings();
      const nextScenarioReturns = { ...currentSim.scenarioReturns };
      if (Object.keys(cleanedReturns).length > 0) nextScenarioReturns[scen] = cleanedReturns;
      else delete nextScenarioReturns[scen];
      const nextScenarioInflation = { ...currentSim.scenarioInflation };
      if (Math.abs(infVal - DEFAULT_SCENARIO_INFLATION[scen]) > 0.001) nextScenarioInflation[scen] = infVal;
      else delete nextScenarioInflation[scen];
      return {
        ...prev,
        settings: {
          ...prev.settings,
          simulator: {
            ...currentSim,
            scenarioReturns: nextScenarioReturns,
            scenarioInflation: nextScenarioInflation,
          },
        },
      };
    });
    setScenarioSaveNotice(`Perubahan skenario "${SCENARIOS[scen].label}" tersimpan.`);
  };

  // Simulation Computations
  const customDynamicSeries51 = useMemo(
    () =>
      calcScenarioSeries(
        init,
        monthly,
        stepUp,
        weights,
        activeCustomReturns,
        scenario,
        crisisOnsetYear,
        51,
        btcScenario,
        rebalanceMode,
        fxMode,
        milestones,
      ),
    [init, monthly, stepUp, weights, activeCustomReturns, scenario, crisisOnsetYear, btcScenario, rebalanceMode, fxMode, milestones],
  );

  const portfolioAt = useCallback(
    (years: number) => {
      if (years === 0) return init;
      const lower = Math.floor(years);
      const upper = Math.ceil(years);
      if (lower === upper) return customDynamicSeries51[lower]?.portfolio ?? init;
      const valL = customDynamicSeries51[lower]?.portfolio ?? init;
      const valU = customDynamicSeries51[upper]?.portfolio ?? init;
      return valL + (valU - valL) * (years - lower);
    },
    [customDynamicSeries51, init],
  );

  const effectiveCagr = useMemo(() => {
    if (!isValid) return 0;
    return (
      ASSETS.reduce((sum, a) => {
        const returns = getScenarioReturns(scenario, a.key, crisisOnsetYear, 20, btcScenario);
        const defaultCagr = getReturnsCagr(returns);
        const rate = activeCustomReturns[a.key] !== undefined ? Number(activeCustomReturns[a.key]) : defaultCagr;
        return sum + (weights[a.key] || 0) * rate;
      }, 0) / 100
    );
  }, [weights, scenario, crisisOnsetYear, activeCustomReturns, isValid, btcScenario]);

  const purePortfolio21 = useMemo(
    () => calcPureSeries(weights, scenario, crisisOnsetYear, activeCustomReturns, 21, btcScenario, rebalanceMode, fxMode),
    [weights, scenario, crisisOnsetYear, activeCustomReturns, btcScenario, rebalanceMode, fxMode],
  );
  const maxDrawdownPct = useMemo(
    () => getSeriesMaxDrawdown(purePortfolio21.map((p) => p.value)),
    [purePortfolio21],
  );

  // FIRE Computations
  const withdrawalMultiplier = withdrawalRate > 0 ? 100 / withdrawalRate : 0;
  const fireNumber = fireTarget > 0 && withdrawalMultiplier > 0 ? fireTarget * 12 * withdrawalMultiplier : 0;
  const currentValue = portfolioAt(0);
  const fireProgress = fireNumber > 0 ? Math.min(100, (currentValue / fireNumber) * 100) : 0;
  const fireGap = Math.max(0, fireNumber - currentValue);

  let fireYear: number | null = null;
  let fireNominalTarget = 0;
  for (let year = 0; year <= 50; year++) {
    const inflatedTarget = fireNumber * getInflationFactor(scenario, crisisOnsetYear, year, customInflation);
    if (customDynamicSeries51[year].portfolio >= inflatedTarget) {
      fireYear = year;
      fireNominalTarget = inflatedTarget;
      break;
    }
  }

  // Monte Carlo (runs for max horizon needed)
  const mcYears = Math.max(chartHorizon, isChartMaximized ? maximizedHorizon : 0, 20);
  const monteCarlo = useMemo(
    () =>
      runMonteCarloSimulation({
        init,
        monthly,
        stepUp,
        weights,
        customReturns: activeCustomReturns,
        scenarioId: scenario,
        onsetYear: crisisOnsetYear,
        years: mcYears,
        btcScenario,
        rebalanceMode,
        fxMode,
        milestones,
        fireNumber,
        customInflation,
      }),
    [
      init,
      monthly,
      stepUp,
      weights,
      activeCustomReturns,
      scenario,
      crisisOnsetYear,
      mcYears,
      btcScenario,
      rebalanceMode,
      fxMode,
      milestones,
      fireNumber,
      customInflation,
    ],
  );

  // Chart Datasets
  const projectionChartData = useMemo(() => {
    const base = init > 0 ? init : 1;
    return Array.from({ length: chartHorizon + 1 }, (_, year) => {
      const nom = portfolioAt(year);
      const r = realValue(nom, scenario, crisisOnsetYear, year, customInflation);
      const inv = totalInvested(init, monthly, year, stepUp, milestones);
      const mc = monteCarlo.bands[year];
      return {
        year,
        nominal: unitMode === "nominal" ? nom : nom / base,
        real: unitMode === "nominal" ? r : r / base,
        invested: unitMode === "nominal" ? inv : inv / base,
        p10: mc ? (unitMode === "nominal" ? mc.p10 : mc.p10 / base) : undefined,
        p50: mc ? (unitMode === "nominal" ? mc.p50 : mc.p50 / base) : undefined,
        p90: mc ? (unitMode === "nominal" ? mc.p90 : mc.p90 / base) : undefined,
      };
    });
  }, [chartHorizon, portfolioAt, init, monthly, stepUp, milestones, unitMode, scenario, crisisOnsetYear, customInflation, monteCarlo.bands]);

  const maximizedChartData = useMemo(() => {
    if (!isChartMaximized) return [];
    const base = init > 0 ? init : 1;
    return Array.from({ length: maximizedHorizon + 1 }, (_, year) => {
      const nom = portfolioAt(year);
      const r = realValue(nom, scenario, crisisOnsetYear, year, customInflation);
      const inv = totalInvested(init, monthly, year, stepUp, milestones);
      const mc = monteCarlo.bands[year];
      return {
        year,
        nominal: unitMode === "nominal" ? nom : nom / base,
        real: unitMode === "nominal" ? r : r / base,
        invested: unitMode === "nominal" ? inv : inv / base,
        p10: mc ? (unitMode === "nominal" ? mc.p10 : mc.p10 / base) : undefined,
        p50: mc ? (unitMode === "nominal" ? mc.p50 : mc.p50 / base) : undefined,
        p90: mc ? (unitMode === "nominal" ? mc.p90 : mc.p90 / base) : undefined,
      };
    });
  }, [isChartMaximized, maximizedHorizon, portfolioAt, init, monthly, stepUp, milestones, unitMode, scenario, crisisOnsetYear, customInflation, monteCarlo.bands]);

  const allScenData = useMemo(() => {
    if (!isValid) return null;
    const len = chartHorizon + 1;
    const ids: ScenarioId[] = ["normal", "goldilocks", "aiboom", "mild", "stagflasi", "oilshock", "dalio"];
    const map: Record<string, { year: number; value: number }[]> = {};
    ids.forEach((id) => {
      map[id] = calcPureSeries(weights, id, crisisOnsetYear, customReturns[id], len, btcScenario, rebalanceMode, fxMode);
    });
    return Array.from({ length: len }, (_, i) => {
      const row: Record<string, number> = { year: i };
      ids.forEach((id) => {
        row[id] = map[id][i].value;
      });
      return row;
    });
  }, [chartHorizon, weights, customReturns, crisisOnsetYear, isValid, btcScenario, rebalanceMode, fxMode]);

  const maximizedAllScenData = useMemo(() => {
    if (!isValid || !isChartMaximized) return null;
    const len = maximizedHorizon + 1;
    const ids: ScenarioId[] = ["normal", "goldilocks", "aiboom", "mild", "stagflasi", "oilshock", "dalio"];
    const map: Record<string, { year: number; value: number }[]> = {};
    ids.forEach((id) => {
      map[id] = calcPureSeries(weights, id, crisisOnsetYear, customReturns[id], len, btcScenario, rebalanceMode, fxMode);
    });
    return Array.from({ length: len }, (_, i) => {
      const row: Record<string, number> = { year: i };
      ids.forEach((id) => {
        row[id] = map[id][i].value;
      });
      return row;
    });
  }, [isValid, isChartMaximized, maximizedHorizon, weights, customReturns, crisisOnsetYear, btcScenario, rebalanceMode, fxMode]);

  const presetChartData = useMemo(() => {
    const len = chartHorizon + 1;
    const ser: Record<string, { year: number; value: number }[]> = {};
    const mets: Record<string, ReturnType<typeof getMetrics>> = {};
    allPresets.forEach((p) => {
      const w = { ...emptyWeights(), ...p.weights } as WeightMap;
      ser[p.id] = calcPureSeries(w, scenario, crisisOnsetYear, {}, len, btcScenario, rebalanceMode, fxMode);
      mets[p.id] = getMetrics(ser[p.id]);
    });
    const customSer = calcPureSeries(weights, scenario, crisisOnsetYear, activeCustomReturns, len, btcScenario, rebalanceMode, fxMode);
    const customMets = getMetrics(customSer);
    const chart = Array.from({ length: len }, (_, i) => {
      const row: Record<string, number> = { year: i };
      allPresets.forEach((p) => {
        row[p.id] = ser[p.id][i].value;
      });
      row.custom = customSer[i].value;
      return row;
    });
    return { chart, metrics: mets, customMetrics: customMets };
  }, [chartHorizon, allPresets, weights, scenario, crisisOnsetYear, activeCustomReturns, btcScenario, rebalanceMode, fxMode]);

  const maximizedPresetChartData = useMemo(() => {
    if (!isChartMaximized) return null;
    const len = maximizedHorizon + 1;
    const ser: Record<string, { year: number; value: number }[]> = {};
    allPresets.forEach((p) => {
      const w = { ...emptyWeights(), ...p.weights } as WeightMap;
      ser[p.id] = calcPureSeries(w, scenario, crisisOnsetYear, {}, len, btcScenario, rebalanceMode, fxMode);
    });
    const customSer = calcPureSeries(weights, scenario, crisisOnsetYear, activeCustomReturns, len, btcScenario, rebalanceMode, fxMode);
    return Array.from({ length: len }, (_, i) => {
      const row: Record<string, number> = { year: i };
      allPresets.forEach((p) => {
        row[p.id] = ser[p.id][i].value;
      });
      row.custom = customSer[i].value;
      return row;
    });
  }, [isChartMaximized, maximizedHorizon, allPresets, weights, scenario, crisisOnsetYear, activeCustomReturns, btcScenario, rebalanceMode, fxMode]);

  const driftChartData = useMemo(
    () =>
      customDynamicSeries51.slice(0, chartHorizon + 1).map((row) => ({
        year: row.year,
        ...row.weightsSnapshot,
      })),
    [customDynamicSeries51, chartHorizon],
  );

  const maximizedDriftChartData = useMemo(
    () =>
      customDynamicSeries51.slice(0, maximizedHorizon + 1).map((row) => ({
        year: row.year,
        ...row.weightsSnapshot,
      })),
    [customDynamicSeries51, maximizedHorizon],
  );

  const recommendedPresets = useMemo(() => {
    if (allPresets.length === 0) return null;
    let bestReturn = allPresets[0];
    let safest = allPresets[0];
    for (const p of allPresets) {
      const m = presetChartData.metrics[p.id];
      const bestM = presetChartData.metrics[bestReturn.id];
      const safeM = presetChartData.metrics[safest.id];
      if (!m || !bestM || !safeM) continue;
      if (Number(m.cagr) > Number(bestM.cagr)) bestReturn = p;
      if (Number(m.maxDD) < Number(safeM.maxDD) || (Number(m.maxDD) === Number(safeM.maxDD) && Number(m.cagr) > Number(safeM.cagr))) {
        safest = p;
      }
    }
    return {
      bestReturn,
      bestReturnMetrics: presetChartData.metrics[bestReturn.id],
      safest,
      safestMetrics: presetChartData.metrics[safest.id],
    };
  }, [allPresets, presetChartData.metrics]);

  const combinedTableRows = useMemo(() => {
    const rows = [];
    if (isValid && presetChartData.customMetrics) {
      rows.push({
        id: "custom",
        label: "⚙️ Custom Portfolio (Anda)",
        desc: "Komposisi yang sedang Anda atur",
        color: "#f43f5e",
        weights,
        metrics: presetChartData.customMetrics,
      });
    }
    allPresets.forEach((p) => {
      rows.push({
        id: p.id,
        label: p.label,
        desc: p.desc,
        color: p.color,
        weights: { ...emptyWeights(), ...p.weights } as WeightMap,
        metrics: presetChartData.metrics[p.id],
      });
    });
    return rows;
  }, [isValid, weights, presetChartData, allPresets]);

  // Pro Lab Computations
  const healthScore = useMemo(
    () => calcPortfolioHealth(weights, effectiveCagr, crisisOnsetYear, btcScenario, rebalanceMode, fxMode),
    [weights, effectiveCagr, crisisOnsetYear, btcScenario, rebalanceMode, fxMode],
  );
  const stressTests = useMemo(() => runHistoricalStressTests(weights), [weights]);
  const fireMilestones = useMemo(
    () => calcFireMilestones(customDynamicSeries51, fireNumber, effectiveCagr, scenario, crisisOnsetYear, customInflation),
    [customDynamicSeries51, fireNumber, effectiveCagr, scenario, crisisOnsetYear, customInflation],
  );
  const retirementDrawdown = useMemo(() => {
    const startingBalance = fireYear !== null ? portfolioAt(fireYear) : portfolioAt(20);
    return calcRetirementDrawdown({
      startingBalance,
      withdrawalRate,
      effectiveCagr,
      inflationRate: inflation,
      years: 30,
    });
  }, [fireYear, portfolioAt, withdrawalRate, effectiveCagr, inflation]);

  // Export CSV & Share Summary
  const handleExportCsv = () => {
    const headers = ["Tahun", "Rebalance", "Kurs_FX", "Nominal_Proyeksi_Jt", "Nilai_Riil_Jt", "Total_Modal_Jt"];
    if (showMonteCarlo) headers.push("MC_P10_Jt", "MC_P50_Jt", "MC_P90_Jt");

    const rows = maximizedChartData.map((d) => {
      const row: Array<string | number> = [
        d.year,
        rebalanceMode,
        fxMode,
        Math.round(d.nominal * 100) / 100,
        Math.round(d.real * 100) / 100,
        Math.round(d.invested * 100) / 100,
      ];
      if (showMonteCarlo) {
        row.push(
          Math.round((d.p10 ?? 0) * 100) / 100,
          Math.round((d.p50 ?? 0) * 100) / 100,
          Math.round((d.p90 ?? 0) * 100) / 100,
        );
      }
      return row.join(",");
    });

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows].join("\n");
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", `aegis_simulasi_${scenario}_${maximizedHorizon}thn.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopySummary = async () => {
    const activeList = ASSETS.filter((a) => (weights[a.key] || 0) > 0)
      .map((a) => `${a.label} ${weights[a.key]}%`)
      .join(", ");
    const text = [
      `📊 Ringkasan Simulasi Aegis (${sc.label})`,
      `• Komposisi: ${activeList}`,
      `• Rebalance: ${rebalanceMode} | Kurs FX: ${fxMode}`,
      `• Modal Awal: ${displayCurrency(init)} | DCA/bln: ${displayCurrency(monthly)} (+${stepUp}%/thn)`,
      `• Proyeksi 10 Thn: ${displayCurrency(portfolioAt(10))} | 20 Thn: ${displayCurrency(portfolioAt(20))}`,
      `• CAGR Efektif: ${effectiveCagr.toFixed(1)}%/thn | Max DD: -${maxDrawdownPct.toFixed(1)}%`,
      `• Target FIRE (${withdrawalRate}% SWR): ${fireYear !== null ? `Tahun ke-${fireYear}` : ">50 thn"} (Peluang 20th: ${monteCarlo.fireProbabilities[20] ?? 0}%)`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const yearsForBreakdown = selectedHorizon ?? 10;

  return (
    <div className="py-2">
      <Card className="overflow-hidden p-4 sm:p-6 bg-zinc-950/75 border-white/10 shadow-2xl backdrop-blur-xl text-zinc-100">
        <div className="space-y-5" id="investment-calculator">
          {/* TOP COMMAND BAR */}
          <div className="flex flex-col gap-4 border-b border-white/10 pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-400/90">
                  Aegis Simulator 2026
                </p>
                <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-400">
                  Dynamic Path + Monte Carlo
                </span>
              </div>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-white">
                Simulasikan Portofolio Multi-Aset
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Snapshot Pull Button (Logged-in) / Login CTA (Guest) */}
              {isLoggedIn ? (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsSnapshotPopoverOpen(!isSnapshotPopoverOpen)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/20 transition cursor-pointer"
                  >
                    <Database className="h-3.5 w-3.5 text-amber-400" />
                    <span>Tarik Snapshot</span>
                  </button>

                  {isSnapshotPopoverOpen && (
                    <div className="absolute right-0 z-30 mt-2 w-80 rounded-xl border border-white/15 bg-[#0c1018] p-3.5 shadow-2xl space-y-2.5">
                      <div className="text-xs font-semibold text-white">Tarik Data Snapshot Live</div>
                      {sortedSnapshots.length > 0 ? (
                        <>
                          <select
                            value={effectiveSnapshotId}
                            onChange={(e) => {
                              setSelectedSnapshotId(e.target.value);
                              setPulledSnapshotInfo(null);
                            }}
                            className="w-full rounded-lg border border-white/10 bg-[#070a10] px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400"
                          >
                            {sortedSnapshots.map((snap) => (
                              <option key={snap.id} value={snap.id}>
                                {snap.date} — {displayCurrency(snap.totalValue / 1_000_000)}
                                {snap.notes ? ` (${snap.notes})` : ""}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={handlePullFromSnapshot}
                            className="w-full rounded-lg bg-amber-500 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 transition cursor-pointer"
                          >
                            Terapkan ke Simulator
                          </button>
                        </>
                      ) : (
                        <p className="text-[11px] text-zinc-400">
                          Belum ada snapshot tersimpan. Buat snapshot di menu Snapshots terlebih dahulu.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 shadow-[0_0_16px_rgba(245,158,11,0.3)] hover:bg-amber-400 transition"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Masuk untuk Simulasi Live</span>
                </Link>
              )}

              {/* Simple vs Pro Mode Toggle */}
              <div className="inline-flex rounded-lg border border-white/10 bg-[#090b11] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setIsProMode(false);
                    setMode("portfolio");
                    setUnitMode("nominal");
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    !isProMode ? "bg-white/15 text-white" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Simple
                </button>
                <button
                  type="button"
                  onClick={() => setIsProMode(true)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    isProMode ? "bg-amber-500/20 text-amber-200 border border-amber-400/30" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  Pro
                </button>
              </div>

              {/* Glossary Button */}
              <button
                type="button"
                onClick={() => setIsGlossaryOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:border-amber-400/40 hover:bg-white/10 hover:text-white transition cursor-pointer"
                title="Buka Glosarium Istilah Keuangan & FIRE"
              >
                <BookOpen className="h-3.5 w-3.5 text-amber-400" />
                <span>Istilah</span>
              </button>

              {/* Copy Summary */}
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
                title="Salin ringkasan simulasi ke clipboard"
              >
                {copiedSummary ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedSummary ? "Tersalin" : "Ringkasan"}</span>
              </button>
            </div>
          </div>

          {/* Pulled Snapshot Toast / Guest Invitation Strip */}
          {isLoggedIn && pulledSnapshotInfo && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
              <span className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>
                  Data snapshot <strong>{pulledSnapshotInfo.date}</strong> diterapkan (Modal{" "}
                  {displayCurrency(pulledSnapshotInfo.initMillions)}
                  {pulledSnapshotInfo.hasMappedWeights ? " + alokasi aset live" : ""}).
                </span>
              </span>
              <button
                type="button"
                onClick={() => setPulledSnapshotInfo(null)}
                className="text-[11px] text-emerald-300/80 hover:text-white cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {!isLoggedIn && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-amber-400/20 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent px-4 py-2.5">
              <p className="flex items-center gap-2 text-xs text-zinc-300">
                <Sparkles className="h-4 w-4 text-amber-400 shrink-0" />
                <span>
                  Login untuk menarik saldo &amp; komposisi portofolio live dari snapshot Anda serta menyimpan preset, skenario, modal, dan target FIRE.
                </span>
              </p>
              <Link href="/" className="shrink-0 text-xs font-semibold text-amber-300 hover:text-amber-200">
                Masuk Sekarang →
              </Link>
            </div>
          )}

          {/* MAIN FOCUS: HERO KPI STRIP + FULL-WIDTH GROWTH CHART */}
          <div className="space-y-6">
            <div className="space-y-4">
              <HeroKpiStrip
                isProMode={isProMode}
                portfolioAt={portfolioAt}
                scenario={scenario}
                crisisOnsetYear={crisisOnsetYear}
                customInflation={customInflation}
                inflation={inflation}
                selectedHorizon={selectedHorizon}
                setSelectedHorizon={setSelectedHorizon}
                chartHorizon={chartHorizon}
                effectiveCagr={effectiveCagr}
                maxDrawdownPct={maxDrawdownPct}
                fireYear={fireYear}
                fireProbabilities={monteCarlo.fireProbabilities}
                showMonteCarlo={showMonteCarlo}
                privacyMode={privacyMode}
              />

              <SimulatorCharts
                mode={mode}
                setMode={setMode}
                isProMode={isProMode}
                unitMode={unitMode}
                setUnitMode={setUnitMode}
                chartHorizon={chartHorizon}
                setChartHorizon={setChartHorizon}
                isLogScale={isLogScale}
                setIsLogScale={setIsLogScale}
                showTargetLine={showTargetLine}
                setShowTargetLine={setShowTargetLine}
                showMonteCarlo={showMonteCarlo}
                setShowMonteCarlo={setShowMonteCarlo}
                onMaximize={() => setIsChartMaximized(true)}
                isValid={isValid}
                privacyMode={privacyMode}
                init={init}
                scenario={scenario}
                activePreset={activePreset}
                allPresets={allPresets}
                applyPreset={applyPreset}
                setActivePresetCustom={() => setActivePreset("")}
                fireNumber={fireNumber}
                projectionChartData={projectionChartData}
                allScenData={allScenData}
                presetChartData={presetChartData}
                driftChartData={driftChartData}
                weights={weights}
                combinedTableRows={combinedTableRows}
              />
            </div>

            <ControlDeck
              activeTab={controlTab}
              setActiveTab={setControlTab}
              isProMode={isProMode}
              isLoggedIn={isLoggedIn}
              privacyMode={privacyMode}
              init={init}
              setInit={(v) => { setInit(v); setCapitalSaveNotice(""); }}
              monthly={monthly}
              setMonthly={(v) => { setMonthly(v); setCapitalSaveNotice(""); }}
              stepUp={stepUp}
              setStepUp={(v) => { setStepUp(v); setCapitalSaveNotice(""); }}
              isCapitalDirty={isCapitalDirty}
              isCapitalCustomized={isCapitalCustomized}
              handleSaveCapital={handleSaveCapital}
              handleResetCapital={handleResetCapital}
              capitalSaveNotice={capitalSaveNotice}
              milestones={milestones}
              onAddMilestone={(m) => {
                setMilestones((prev) => [...prev, { ...m, id: `ms_${Date.now()}` }]);
                setProSettingsNotice("");
              }}
              onRemoveMilestone={(id) => {
                setMilestones((prev) => prev.filter((item) => item.id !== id));
                setProSettingsNotice("");
              }}
              areMilestonesDirty={areMilestonesDirty}
              handleSaveProSettings={handleSaveProSettings}
              proSettingsNotice={proSettingsNotice}
              allPresets={allPresets}
              editingPresetId={editingPresetId}
              applyPreset={applyPreset}
              weights={weights}
              setW={setW}
              total={total}
              isValid={isValid}
              handleNormalize={handleNormalize}
              effectiveCagr={effectiveCagr}
              isPresetDirty={isPresetDirty}
              editingPresetObj={editingPresetObj}
              handleSavePresetEdits={handleSavePresetEdits}
              handleResetPresetOverride={handleResetPresetOverride}
              handleDeleteCustomPreset={handleDeleteCustomPreset}
              isCreatingPreset={isCreatingPreset}
              setIsCreatingPreset={setIsCreatingPreset}
              newPresetName={newPresetName}
              setNewPresetName={setNewPresetName}
              handleSaveAsNewPreset={handleSaveAsNewPreset}
              presetSaveNotice={presetSaveNotice}
              openAllWeightsModal={() => setIsWeightsModalOpen(true)}
              recommendedPresets={recommendedPresets}
              scenario={scenario}
              setScenario={setScenario}
              crisisOnsetYear={crisisOnsetYear}
              setCrisisOnsetYear={setCrisisOnsetYear}
              inflation={inflation}
              activeInflationRates={activeInflationRates}
              isScenarioDirty={isScenarioDirty}
              hasSavedScenarioOverride={hasSavedScenarioOverride}
              handleSaveScenarioEdits={handleSaveScenarioEdits}
              openReturnsModal={(scen) => {
                setSelectedScenarioForEdit(scen);
                setIsReturnsModalOpen(true);
              }}
              btcScenario={btcScenario}
              setBtcScenario={setBtcScenario}
              rebalanceMode={rebalanceMode}
              setRebalanceMode={(m) => { setRebalanceMode(m); setProSettingsNotice(""); }}
              fxMode={fxMode}
              setFxMode={(m) => { setFxMode(m); setProSettingsNotice(""); }}
              isProEngineDirty={isProEngineDirty}
            />

            <ProLabModules
              isProMode={isProMode}
              isLoggedIn={isLoggedIn}
              privacyMode={privacyMode}
              scenario={scenario}
              btcScenario={btcScenario}
              crisisOnsetYear={crisisOnsetYear}
              customInflation={customInflation}
              weights={weights}
              activeCustomReturns={activeCustomReturns}
              customDynamicSeries51={customDynamicSeries51}
              yearsForBreakdown={yearsForBreakdown}
              fireTarget={fireTarget}
              setFireTarget={(v) => { setFireTarget(v); setFireSaveNotice(""); }}
              withdrawalRate={withdrawalRate}
              setWithdrawalRate={(v) => { setWithdrawalRate(v); setFireSaveNotice(""); }}
              fireNumber={fireNumber}
              fireProgress={fireProgress}
              fireGap={fireGap}
              fireYear={fireYear}
              fireNominalTarget={fireNominalTarget}
              isFireDirty={isFireDirty}
              isFireCustomized={isFireCustomized}
              handleSaveFire={handleSaveFire}
              handleResetFire={handleResetFire}
              fireSaveNotice={fireSaveNotice}
              fireMilestones={fireMilestones}
              fireProbabilities={monteCarlo.fireProbabilities}
              retirementDrawdown={retirementDrawdown}
              healthScore={healthScore}
              stressTests={stressTests}
            />
          </div>
        </div>
      </Card>

      <WeightsModal
        isOpen={isWeightsModalOpen}
        onClose={() => setIsWeightsModalOpen(false)}
        weights={weights}
        setW={setW}
        total={total}
        isValid={isValid}
        handleNormalize={handleNormalize}
        scenario={scenario}
        crisisOnsetYear={crisisOnsetYear}
        btcScenario={btcScenario}
        isLoggedIn={isLoggedIn}
        editingPresetObj={editingPresetObj}
        isPresetDirty={isPresetDirty}
        handleSavePresetEdits={handleSavePresetEdits}
      />

      <ReturnsModal
        isOpen={isReturnsModalOpen}
        onClose={() => setIsReturnsModalOpen(false)}
        selectedScenarioForEdit={selectedScenarioForEdit}
        crisisOnsetYear={crisisOnsetYear}
        btcScenario={btcScenario}
        scenarioInflation={scenarioInflation}
        setScenarioInflationValue={(scen, val) => {
          setScenarioInflation((prev) => ({ ...prev, [scen]: val }));
          setScenarioSaveNotice("");
        }}
        defaultInflationByScenario={DEFAULT_SCENARIO_INFLATION}
        customReturns={customReturns}
        handleCagrOverrideForScenario={(scen, key, val) => {
          setCustomReturns((prev) => ({
            ...prev,
            [scen]: { ...prev[scen], [key]: val === "" ? undefined : Number(val) },
          }));
          setScenarioSaveNotice("");
        }}
        resetScenarioOverrides={(scen) => {
          setCustomReturns((prev) => ({ ...prev, [scen]: {} }));
          setScenarioInflation((prev) => ({ ...prev, [scen]: DEFAULT_SCENARIO_INFLATION[scen] }));
          setScenarioSaveNotice("");
        }}
        isLoggedIn={isLoggedIn}
        isScenarioDirty={isScenarioDirty}
        handleSaveScenarioEdits={handleSaveScenarioEdits}
        scenarioSaveNotice={scenarioSaveNotice}
      />

      <MaximizedChartModal
        isOpen={isChartMaximized}
        onClose={() => setIsChartMaximized(false)}
        mode={mode}
        setMode={setMode}
        isProMode={isProMode}
        unitMode={unitMode}
        setUnitMode={setUnitMode}
        maximizedHorizon={maximizedHorizon}
        setMaximizedHorizon={setMaximizedHorizon}
        isLogScale={isLogScale}
        setIsLogScale={setIsLogScale}
        showTargetLine={showTargetLine}
        setShowTargetLine={setShowTargetLine}
        showMonteCarlo={showMonteCarlo}
        setShowMonteCarlo={setShowMonteCarlo}
        privacyMode={privacyMode}
        isLoggedIn={isLoggedIn}
        isValid={isValid}
        init={init}
        scenario={scenario}
        setScenario={setScenario}
        crisisOnsetYear={crisisOnsetYear}
        setCrisisOnsetYear={setCrisisOnsetYear}
        btcScenario={btcScenario}
        setBtcScenario={setBtcScenario}
        allPresets={allPresets}
        activePreset={activePreset}
        applyPreset={applyPreset}
        weights={weights}
        maximizedChartData={maximizedChartData}
        maximizedAllScenData={maximizedAllScenData}
        maximizedPresetChartData={maximizedPresetChartData}
        maximizedDriftChartData={maximizedDriftChartData}
        fireTarget={fireTarget}
        setFireTarget={(v) => { setFireTarget(v); setFireSaveNotice(""); }}
        withdrawalRate={withdrawalRate}
        setWithdrawalRate={(v) => { setWithdrawalRate(v); setFireSaveNotice(""); }}
        fireNumber={fireNumber}
        fireYear={fireYear}
        isFireDirty={isFireDirty}
        isFireCustomized={isFireCustomized}
        handleSaveFire={handleSaveFire}
        handleResetFire={handleResetFire}
        fireSaveNotice={fireSaveNotice}
        handleExportCsv={handleExportCsv}
      />

      <GlossaryModal isOpen={isGlossaryOpen} onClose={() => setIsGlossaryOpen(false)} />
    </div>
  );
}
