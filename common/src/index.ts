export { default as constants } from "./constants.js"

export {
    ATIS_LVP_AIRPORTS,
    isAtisLvpAirport,
    atisTextHasLvp,
    type AtisLvpAirport,
} from "./atis-lvp.js"

// Types
export type {
    StripType,
    FlightRules,
    WakeCategory,
    FssReneMark,
    PaperStripFamily,
    FlightStrip,
    Section,
    Bay,
    EfsLayout,
    Gap,
    DclMode,
    UiSettings,
    AutoLopSsrMode,
    AutoFitStripSizeMode,
    StandMenuLayout,
    StripPrintSound,
    StripPrintMode,
    StripLook,
    PaperInfoKind,
    AirportAtisInfo,
    ScribbleStrokePayload,
    ScribbleCanvas,
    WorkspaceSortFlow,
    SharedSavedWorkspaceLayout,
    SharedWorkspaceStore,
} from "./types.js"

export {
    DEFAULT_UI_SETTINGS,
    EMPTY_SHARED_WORKSPACE_STORE,
    PAPER_INFO_KINDS,
    isPaperInfoKind,
    isAutoLopSsrMode,
    isAutoFitStripSizeMode,
    isStandMenuLayout,
    isValidHoppieLogonCode,
} from "./types.js"

export {
    ESSA_RWY_COMBINATIONS,
    ESSA_QUICKREF_KEYS,
    ESSA_PHYSICAL_RWY_PAIRS,
    VATIRIS_QUICKREF_BASE,
    resolveEssaRwyConfigId,
    type ResolveEssaRwyConfigOptions,
    formatEssaRwyConfigLabel,
    formatEssaRwyPdfName,
    formatEssaArrDisplay,
    findMatchingEssaRwyConfigs,
    getEssaRwyCombination,
    isEssaRwyDayHours,
    normalizeEssaRwy,
    essaRwyQuickrefImageId,
    essaRwyQuickrefImageUrl,
    essaPhysicalPairForRunway,
    essaPhysicalPairFromSectionId,
    essaRunwaySectionId,
    formatEssaRunwaySectionTitle,
    isEssaDynamicRunwaySectionId,
} from "./essa-rwy-config.js"
export type { EssaRwyCombination, EssaPhysicalRwyPair } from "./essa-rwy-config.js"

export {
    normalizeEssaProcText,
    isEssaRnpStar,
    isEssaIlsLikeRnpLetter,
    essaRnpLetterFromStar,
    essaRnpIndicatorLabel,
    essaRnpCflLabel,
    parseEssaRnpOpText,
    isEssaRnpOpTextScratch,
    essaParallelBreakoutPair,
    essaRnpBreakoutRunways,
} from "./essa-rnp.js"
export type { EssaBreakoutRunway, EssaRnpOpTextMatch } from "./essa-rnp.js"

export {
    essaSccLookupDesignator,
    parseEssaSccFromWxText,
    resolveEssaSepNm,
    resolveEssaDlvNm,
    isEssaSingleRwyConfig,
    isEssaImcFromMetar,
    resolveEssaDepGapNm,
    computeEssaSepIndicators,
    mergeEssaSepIndicators,
    nextEssaSepCycleValue,
    ESSA_SEP_CYCLE,
} from "./essa-sep-indicators.js"
export type { EssaSepIndicators, EssaSepOverrides, EssaSepField } from "./essa-sep-indicators.js"

export {
    isRunwayOrderSectionId,
    runwayLuRank,
    compareRunwayLuOrder,
    sortRunwayLuOrder,
} from "./runway-strip-order.js"
export type { RunwayOrderStrip } from "./runway-strip-order.js"

export {
    isPushStartFamilySectionId,
    canonicalPushStartSectionId,
} from "./push-start-section.js"

export {
    isLocalInboundPresentation,
    isLocalArrSideSection,
    isLocalDepSideSection,
} from "./local-strip.js"
export type { LocalStripPresentationFields } from "./local-strip.js"

export {
    DEFAULT_TRANSITION_ALTITUDE_FT,
    parseAltitudeToFeet,
    parseManualCfl,
    formatStripAltitude,
    formatEfsLevel,
    formatCflMenuLabel,
    buildCflMenuOptions,
    isAltitudeAtOrBelowTa,
    isApproachClearanceLabel,
} from "./altitude-format.js"

export {
    FAA_TO_ICAO,
    faaToIcaoEquip,
    formatFaaEquipDisplay,
    isFaaEquipLetter,
} from "./faa-equipment.js"

export {
    formatSidForDisplay,
    formatTrackSidDisplay,
    formatVectorSidDisplay,
    parseVectorSidName,
    parseTrackSid,
    parseTrackSidParts,
    isTwoHeadingTrackSid,
    isOneHeadingTrackSid,
    normalizeSidName,
    sidsMatch,
    hasForcedSidInRoute,
    isTrackSidName,
    isHapziSid,
    isSlowSid,
    isVectorSidName,
    isOffExitVectorSid,
    isIfrSidEligible,
    resolveDisplayFlightRules,
    hasSlowRemark,
    withSlowRemark,
    hasVectRemark,
    withVectRemark,
    formatAhdVectorSidDisplay,
    extractTmaExitPoint,
    extractTmaEntryPoint,
    extractFixFromProcedureName,
    extractSignificantRouteFixes,
} from "./sid-format.js"

export {
    parseRflToFeet,
    isLopFprDepAirport,
    hasExplicitDepRunway,
    fprDepDisplayFix,
    sidFieldLabel,
    resolveLopAutoDirect,
    resolveLopSuggestDirects,
    resolveLopDirectHighlights,
} from "./auto-direct.js"
export type { LopDirectMode, LopDirectSuggestion, LopDirectInput } from "./auto-direct.js"

export { parsePobFromRemarks, withPobInRemarks } from "./fpl-remarks.js"

export {
    normalizeEsggArrRwy,
    esggStarEntryFix,
    esggArrAppSide,
    esggArrSectorCode,
} from "./esgg-arr-sector.js"
export type { EsggArrAppSide } from "./esgg-arr-sector.js"

export {
    requiresAccCoordination,
    requiresSsrCoordination,
    isType1AtsAirport,
    shouldKeepLivePrintAssrEta,
    resolveEssaHeavyPreferredDepRwy,
    resolveEssaActiveDepRwyCorrection,
    ESMS_AUTO_COORD_INIT_XFL_FT,
    ESMS_AUTO_COORD_REPLY_XFL_FT,
    ESMS_AUTO_COORD_EXITS,
    normalizeEsmsAutoCoordRwy,
    isEsmsAutoCoordSid,
    isEsmsAutoCoordReplyAltitude,
    sidMatchesEssaMdi2MinExit,
    needsEssaMdi2MinSidBox,
    needsEssaEastSidBox,
} from "./airport-rules.js"
export type {
    SsrCoordinationOpts,
    EssaHeavyPreferredDepRwyInput,
    EssaActiveDepRwyCorrectionInput,
    EssaMdi2MinSidBoxInput,
    EssaAppDepNextSector,
} from "./airport-rules.js"

export {
    normalizeAircraftTypeDesignator,
    isHeavyAsLeaderAircraftType,
    isThickAtypBorderAircraftType,
} from "./wake-highlight.js"

// WebSocket API messages
export type {
    LayoutMessage,
    StripMessage,
    StripDeleteMessage,
    GapMessage,
    GapDeleteMessage,
    SectionMessage,
    RefreshMessage,
    StatusMessage,
    FeedStatusItem,
    FeedsStatus,
    DclStatusMessage,
    HoppieMessage,
    AtisUpdateMessage,
    EssaSepIndicatorsMessage,
    AupR16Status,
    AupR16Message,
    RwyFlagsMessage,
    ControllerInfo,
    ControllersMessage,
    UserSettingsMessage,
    WorkspaceStoreMessage,
    NotifyMessage,
    PluginDesyncMessage,
    RequestPluginRestartMessage,
    DismissPluginDesyncMessage,
    PmResultMessage,
    ServerMessage,
    RequestMessage,
    ReloadFeedsMessage,
    MoveStripMessage,
    ReorderStripsMessage,
    SetGapMessage,
    SetSectionHeightMessage,
    SetSectionAddFromTopMessage,
    StripActionMessage,
    AssignmentType,
    StripAssignMessage,
    DeleteStripMessage,
    ListDeletedStripsMessage,
    RestoreStripMessage,
    DeletedStripInfo,
    PendingPrintFlightInfo,
    DeletedStripsMessage,
    DclActionMessage,
    DclRejectMessage,
    DclSendMessage,
    DclSetModeMessage,
    SwitchConfigMessage,
    CreateStripMessage,
    UpdateNoteMessage,
    UpdateVehicleStripMessage,
    ReleaseStripMessage,
    ManualTransferMessage,
    ViffReaMessage,
    ViffUpdateEobtMessage,
    SetColumnAirportMessage,
    AddActiveAirportMessage,
    RemoveActiveAirportMessage,
    SetColumnCountMessage,
    UpdateUserSettingsMessage,
    UpdateWorkspaceStoreMessage,
    SetEssaRolesMessage,
    SetEsggRolesMessage,
    SetRwyFlagMessage,
    ConfigInfo,
    ConfigListMessage,
    ScribbleUpdateMessage,
    OpenCidDialogMessage,
    CidSuggestMessage,
    OpenVatIrisSignInMessage,
    ScribbleSetMessage,
    ScribbleSyncPushMessage,
    SetVatsimCidMessage,
    RequestCidSuggestMessage,
    RequestStandMenuMessage,
    GrpStandMessage,
    StandMenuStand,
    StandMenuApron,
    StandMenuMessage,
    InitiateXflCoordinationMessage,
    AcceptCoordinationMessage,
    RefuseCoordinationMessage,
    ClientMessage
} from "./messages.js"

export { isServerMessage, isClientMessage } from "./messages.js"

// Gap utilities (shared between frontend and backend)
export { GAP_BUFFER, gapKey, parseGapKey, calculateGapAdjustments } from "./gap-utils.js"
