/**
 * Configuration module - re-exports from split modules for backward compatibility.
 *
 * The configuration is now split into three modules:
 * - config-types.ts: Type definitions
 * - static-config.ts: Static configuration data
 * - rules-engine.ts: Rule evaluation functions
 */

// Re-export types
export type {
    ControllerRole,
    StripAction,
    FlightDirection,
    ControllerCondition,
    SectionRule,
    ActionRule,
    DeleteRule,
    EuroscopeCommand,
    MoveRule,
    EfsStaticConfig
} from "./config-types.js"

export type { EssaPositionRole, EssaFamily } from "./essa-roles.js"

// Re-export config and setter functions
export {
    staticConfig,
    setMyCallsign,
    setMyAirports,
    setIsController,
    setMyFrequency,
    setMyPositionId,
    setActiveRunways,
    setEssaAssignedRunways,
    applyConfig,
    parseControllerRole,
    isParallelTwr,
    setMyRole,
    updateOnlineController,
    removeOnlineController,
    getControllerFrequency,
    getControllerCallsign,
    getCallsignForPositionId,
    getControllerPositionId,
    getFrequencyForCallsign,
    clearOnlineControllers,
    setActiveAirports,
    setColumnAirport,
    setColumnCount,
    rebuildMultiAirportLayout,
    isEssaRolesConfig,
    setEssaRoles,
    refreshEssaRolesIfAuto,
    restoreEssaRolesFromSettings,
    setWorkspaceOpenSectionIds,
    isEsggRolesConfig,
    setEsggRoles,
    refreshEsggRolesIfAuto,
    restoreEsggRolesFromSettings,
    hasEsggPositionRole,
    isPaperRolesConfig,
    isManualPaperBoardConfig,
    isPaperGroundStateOnly,
    paperUnlinkedAllowsUdpType,
    isPaperStripLook,
    refreshPaperRolesIfAuto,
    setPaperRoles,
    restorePaperRolesFromSettings,
    isPaperEsLinked,
    setPaperEsLinked,
    setPaperOpenSectionIds,
    ensurePaperOpenSection,
    closePaperOpenSection,
    getActingControllerRole,
    normalizeControllerCallsign,
    controllerCallsignsEqual,
} from "./static-config.js"

export type { EsggPositionRole } from "./esgg-roles.js"
export type { PaperPositionRole } from "./paper-roles.js"
export {
    PAPER_CONFIG_FILE,
    isUnifiedPaperConfigFile,
    resolvePaperConfigFile,
    isEsggTowerCallsign,
} from "./paper-roles.js"

// Re-export rules engine functions
export {
    isAtOurAirport,
    determineSectionForFlight,
    determineActionForFlight,
    shouldDeleteFlight,
    determineMoveAction,
    getFieldElevationForFlight
} from "./rules-engine.js"
