// The map: a small round one while you fly or walk, and with M the whole world, where a click takes you.
//
// It comes at the first press, or else after everything that playing needs, and nothing waits for it. It asks the
// engine where you are (`engine2.place()`, which only reads shared memory), the menu which zone stands where
// (`menuWorld.world`), and goes to places the menu's way (`window.menu`). Without a menu, as in test tools, there is
// no map.
// The pictures are made by `tools/map/pictures.ts`. Until they are here, and where one is missing, a zone is a plain
// square in its colour.
(() => {
  // <made by tools/map/pictures.ts>
  const KINDS = {
    "brasscap": { colour: "#9b614b", wide: 12, roads: "M0 -250L1 -240L18 -212L25 -194L27 -172L28 -152L42 -6M250 0L240 -1L226 -7L214 -10L202 -11L190 -10L168 -3L42 -6M0 250L0 203L3 192L10 181L33 155L39 143L42 -6M-250 0L-238 -1L-226 -4L-218 -12L-213 -26L-204 -43L-188 -58L-170 -66L-152 -66L42 -6", low: -242, step: 7.7,
      tops: "hgghgghghgghgghgghgghgghghgghgghgghghhhhhhgghhghhgggggggggggmmgggghhjnmmmrrhhhghhhggggpphw6l__gghghhmnnomrrhhhhhhgghggppt66o--ghggfgmmnnkhhhhhhihhgggggkttq00jiggggehiihhhigghhhhhhhhhiijii0022ghgggeggghhhhhhhhhgghggiigdcdh22hggggddgghhghihhhhghgggghUNNOOOfghghhgcbggihghhhhhghgggWhhCCCCDfhgghhggbahihgghghgiigcKFChBBBBCfgggghggghhhghhgghiiiPECCChhCCCDfghhhhhhhihXWbggggihhCCCCCChCCCDfhghhghhhiiihhTcgahhhDCCCDDhDNTUfgggghhpssrihhhhhTDhhCCBDDFggdgggghgggistuuihhhhhhiiigCBCGXghhigghghhgirssrihhgghhiigihhhhihghgghgghggirsrrhgggdNhhiiihhhhihhjjihghghjgikkiXXUTQPGCiiCCDDbghjppoghggl0lgZbNGQRQQDCChhDCDLghgjppphgggjpkQDCCCDCDCCCBhhDCGVgghhppphghggdTFDCBBCBBCCCDhhFOQUgghhipphhgfVQOCCDCDDCDDCDDhhdggTdkwwghggggfOGDCCDDCOODCCGUiigggdTjwwkgggghfECBCCDCDOOFTXdgiihhggcUgkiggghgfEBCDCDObXXcggggggggghggggggggghfDCCCNXgggghihhggihhhhhhhhiihghgfEDGXgghggglllggghiiikkrwwwwwiggfThihhhhhhglllhjkvwwwwwwywwwwkghghppppppppiggiwwwwww044444z__khgghppqqpqqpiggjxwwww15454489__jggggghjkjiihgggjwwwwwz4544489wshghgghgghghgghgghgghgghgghghgghggh",
      stands: "gbgMgMgMgMgkgMgMgMgMgjgMgjgMgjgMgjgjgkgjgjgkgkgMgjgMgkgjgMgjgjgcgcgAgjgCgPgGgJgTgHgNgNgDgFgHgcgcgTgcgcgjgfghgTgUgagBgcgbgcgcgbgagcf_f4gZgDm7m8m6gHgDgDgJgPg_gqgWgjghg1gcgLgKghgfgCgGgEgd....gLgcgcfnflfwmvmKmXmKmIgyg_g7gngcgUghgcgMgrgggcgFgygqgBgI6KgF..g7gigcgbfne_e-e4mWmL..gugsgUg8g9gkgkgAgXgbgGgTgsg3gkg5tMg-g40f0YgcgOgcgkfPe_e1dugrgpgdgUghg2gcgcgjgchUgagcgRgagPgCgGgvg4gO....0B2u..gcgcgwgid3eBdxgTgegLgSgrgdgLgqgcgrgbgcgighgNgjgsgF........QlQgfygcgcgcgidm....b7gtgYgrgUgsgdgbgMh7gUgbgBgpgPgK........C8......fKgcgcgcgcgggg......gUgsgbgUgZghgchMgUgcglgbgK..C9ClCHCJCMCaCNCBfagcgcgUgNgIgRg6........gNgNgHgkgcgSgQgUgGgAC_CdCZA0AVAcAcAcAcAJfagcgcgSgKgbgMgKgg......gGgGgRgSgMgGgegVgYC8CjCKAlACCsCjCpCzC_CrfagcgUgIgkglgYgng7g4..........gWgigD..gWC_ClCMCACcC6CzCHCDChCjCofigcgbgcgqgfg2gcgUgcgbgrg5............ChCuCbC4AkCXCCCjCjChCE....fygcgcgggug3gcgArvrq..g-gTgbgig7..C9C-ChCfCrChAbC1CZCdCC......g6gygcgkgkg2gcgJrervrurxgOgoghgFgUgcCFCUMjCPCNCAAbCTCECA..gxgsgVgFgRgagcgigrgcgwrVrVrerJgPgCgffz..C2CgC9gegcgbgjABCHCAgmgjgcgcgcgigjgigcg9g1g4gZrHrdrb..gUgPgD..QzCOCAC1CIgM..AcC2Ck..gHgEgFhEgHgEgMgcgcgVgEgSgcgq........Qq..PnPdC2C_CDCQgbAlAQCGCI..gXga..p8pbgPgNgegcgdgS0jgM..C_C5CkCqCwPH....CcA_A7A7AXACCcC6CL..g1gqgwpkpc..gGgcgcgcghgp..C_CcClCTA_A8A4..A9ArAcAcADCnCsCICS..glghgDgig4pcpRg_gcgUgTgJQt..CdCMA3AjAUAEAMAUAcABAbABCTCPCICC....gHgMgKgIgZ..g-gegcgb..QY..CsCZAsAMAAC0CkCcCjC_CzC9CNCKgb......Rs..gFwsgNgkgjgxgugcgb..C-Cz..AlABCwC_CeCRCUCTCcCUCFCAgXgigkgGgr........tkgHgNgNgjgcgb..CGA_ArABC7C_CWCDOPCWCHCB....g8gfgbgNgNg9g6......gtgPgJgSgngcgb..AlATAACkCbCHCC..........g-gwgcgtgSgWgdgUgUgx....gHgVgUgZgcgcgb....CzCUCRCQ....gkgjgigagUgTg3gmgcgIgcg6gegbgQ......gPgRgVgcgcgb..C6CUCD....gngigegTgmgIl1gXgdgcg8g4..gbgQgE......w8wxw7..gGgcgb..........gfgSgRgTgTgWgylDgegcgPgI....w_w4wvwrwrwbwYwjwVwq..gcgb..g5p3pzppp7p8p0p6p4gGgkgqgb..w7wdwcwhwjwRwIwD4942wGwc_2....gcgkgcgcgwpPpUpcpLpdpLpBg1gYgVghw_wTwlwUwcwB4-4r4V4a4d4J9x_E....gcgcgbgcgcggg4....hXg-gcgdgUgjgZgfgZwHwDwAwA4G..4D4H..........fCgcgjgcgcgUgcgjgjgjgjgjgTgbgcgcgzgcgbgkgjgjgjgjgjgjgjgjgjgjgjgjgjgc" },
    "cratefall": { colour: "#7e7566", wide: 12, roads: "M-250 0L-240 0L-222 4L-208 5L-194 4L-155 -3L-145 -3L-121 0L-46 0L-40 2L-29 11L-22 12L-17 12L-13 9L-4 1L-2 0L31 0L37 0L56 5L70 6L138 -2L153 -2L193 -1L202 -3L211 -8L216 -9L221 -8L238 0L250 0M0 -250L0 -241L-4 -234L-4 -212L-9 -188L-17 -107L-19 -97L-23 -82L-24 -77L-22 -60L-22 -20L-20 -15L-11 -6L-10 0L-11 6L-20 15L-22 20L-22 57L-23 80L-17 105L-9 188L-4 212L-4 234L0 242L0 250", low: -5, step: 1.5,
      tops: "JGGJGGJGJGGJGGJGGJGGJGGJGJGGJGGJGYcbdeeedceeefZXZefgffnkfdebaaZGGdcbcdddccefggbVXccggdkiedeceefGJccZfdcPQMVYbYVaaPNOKKSOJIKLIheJGabekkeNIFEEJFGHOPNENJQQGJIKHccGGccekidMJJHJaWFFOLKJNNPPGJJJKddGJabUbXRMKMROebFJOJTjFHLKKKPLLhgJGbcRNMHIJSSIbbFIOERhHGSRKKJLJddGJadaDEFKLLJFFXLFONFMJKTRJJNrgdeJGaaGDEIILLJGGVFFONKLFKTSIIQonggGGccIJEKKGKJGGSIEOOMKMLQQKLHVkjjGJddSRLFIIFFGGQGdTPONUXUSTTMSVkmJGddHOLEEEEIFJOEdTIJJHEVOHLLJNccGGccLOHFEGLMIIMNSSJJIHDTQHGGGHbeGJZZHJFIIFILNPLJMPHGIDHTQHGOPHffJGYXHFFFFFMNcYLKUaFFNEYTMFGJKFabGGddGFFFFHMNcYQKUaHFEEEPNFFFHHWWGJffIJEFPFIJNNLHNPJGFFFOMEFEFHZZJGcdXFEEFJLMIJLNQQGGFFJPPOGGIIddGGccNDDDIIHFGEJFJNHGGKIQOMMIGIbdGJedKFHFHIIIHJHFJUPSMUUYXWVOVUffJGdcFIFFKHFLKHJFEOHKKPOaXMSOORggGGeeHDCCEFFIKKIFFOFLMIKXWWPJRQZYGJbZFCBFGFJJGFIFGOFEFIKVTRSJRPXSJGYRECBBELLMGMMLKOFlnIHXTTMLLRggGJaaIEDDIJOFGGGHEOJLLJIPPPLT_jfgJGbcFJKJHHOFFFEKFOJGEHEVTONV8decGGcfcLIJJFKGGGGGFOKJJJEWTRVUUSfeGJcdXZZOLJdaKMMVaaPKKHGWTOWUOSccJGfgbcddefdcdbabYaccedenmfghkkkgGGcdcccceeedfaacaZbcedepmgghjjkhGJGGJGGJGJGGJGGJGGJGGJGGJGJGGJGGJ",
      stands: "EbEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEcEb............b9..a8c7......Y7EdEa..................b_..Z_Z4..EcEb..cFbaVwc3..bU..aF..fM..gS..EdEZ..................cD........EcEb..bcRI..cZ..DrE-E2EkExDuDnDsQUEuElEkEjEiEkF4FnErElEsEcEj....EcEb..X1XRcrdM..DVEREUEqEbEbDTDMEcEeEdEbEcEbEeEYFmETEuEdEaEaaWawEcEbYHch....S_S4EGEcEcEbEpFiEfEjEcEOEcEcEcEdEbEAEeEcEgElETEKdn..EcEbav..RFXPWA..EsEREMEcEaFiEvDxEbEOEbEcEvEbEkEjEWEcEiEpECE6....EcEb..b0ClCoCmCpEJDZFbFcEWEdEmETEbEeEcErEVETENEoEVFAEVEgEVEi....EcEb..amCPCaDDDBELDBEqFiEbEkEWEcEaEeENEbEbEcEbFAEtEbENEi........EcEbXn..CMDjDjEcEkEUEaEdEzErExEbEdE2E3EcEbFbEcFQENEdEhETEcEJ....EcEbb_..EdEjDlEkEcEcEUErEjEjEpElEcNaEWEcEbEcEeFQElEVEbEbEc......EcEbbP..EdEMDdEUEDEMEiEbEbEbEKEcEPNa..Mk....TV....TfTgEsRXRckH..EcEb....EdElDXDcDcDgEaEcEbEJEbEc..EeEiEfEcDlCz..CVCQEdEcFcEi....EcEb....FcEjEcEkEbEREUEUEUEUESEUJuEuEEETEbCUCbDwE0FXEdElEqEJ....EcEZ....EMEbEqFbEcEbETET....EsEvH9EmFqEnCnCzCoDQEED2EVEUEEFT....EeEkEhEzE4E6EkEsEbENEaEzEzE0EzEbEwQzElEbDkCMD6EzEjDFDoEVEcEcEzEjEiEbEUEMEcEbEUEjEbEDEkENEDECELEcEAQEEEEUEcEbDTELB8DEEUEMEBEHEDEMEcEZff..EdEvEkEpFfEFEV..EiE7EbEH..F-FCEGEVDVCBEIBcDjDMDeDhEqWnXgEeEb....DnDiEbDqD4EaETEsEsEEEAEsFxEmEyFdEcDNDJEAElDOEDEbEcDh....EcEb..cZDODdDaDUDYEHEcETEUEbEjEcE2EeErFjEOEEEk..EGEcEREbEbEB....EcEb..dqCmCSDCEkEZEbEqEcEcEVEbEbEcNaNeNmFN..Tk........FM........EcEb....EtETEBDODSEPEaErFEFDETEdEcEmEzEfEjE2..F4INInIxFc........EcEb..E3ESBeBrBjDCEcEbEbEMFOEnEhEVEeEbEpELEeE1Fo..I3IIF2IbHa....EcEb..EdDUBlBcBcBJEOEbFcEXEkEHEkEbEeEjEbEbDzDwEY..IiIhFeGwIT....EcEb..EcDkBUBcBcBLEfEdEbEbEFECEAEjEmELEDEcDcDiEAI0JYLhFGHNIb....EcEb..EWEYDbBcBSDxEtEHEcEUEUEUEdEbEGEcEpDUEKD7..FmFoGqGYLoL0....EcEb..FXEbFaEyExE9EaEXEMEcEUEcEbEcE-EUEsEbDqDc..KdKYH1LnLgLL....EcEb....EbEcEiEbELFUEjEbErEcEEEbEbEmEwEcDcDdDc..HMHZIVIAJcJQ....EcEb..cLEOECEMEYFSFdEDETFnEUFjETQsEeDUEKDUDCDU..JuHULiLcLbIU....EcEb........aqb-bl..cV....Y7....EcEZ....c8b-b4..........ju......EcEb............dDeA......YD....EcEa....eH..cB..................EcEjEjEjEjEjEjEjEjEjEjEjEjEjEjEzEUEcEkEjEjEjEjEjEjEjEjEjEjEjEjEjEc" },
    "driftwood": { colour: "#75756d", wide: 13, roads: "M0 -250L0 0M0 250L0 0M250 0L0 0M-250 0L0 0", low: -230, step: 7.57,
      tops: "gffgffgfgffgffgffgffgffgfgffgffgfffffffffffffffggfffffffffffffffffffffffffffnnffffffffffffffffffgffpnfhghgffjmgfffffeeeeeffhhffgfffnnjklkjhghkgfffXYUUUUVYeghfffffffimpsrpkhghffffZUUUUddUZeefffgffglq099vmjffffffZUUUddddUafffgfffhkr9__5skgeffffeYUUdRSdUaffffgffgp0-_-6sjgefggggdUUdRZdUUeffgfffgno5-8xojgefggffcUUddddUUefffffffhluvvomhfdeggeYUUUUUUUUUefffgffffhklljhfeffggfZUUUUUUUUUdffgffgggfggggfefffggfaUUUUUUUUXefffffggggeeeeefffiffhcaXUYababcefffgfgggfffffeffiffffiffefffffffffgfgffffffgggggffihffgggggffffffgffgffffffgggggffhhffgggggffffffgfgfffffffffegihffffiffefffhgffffgfffefgfffefhhfiffhddeeehiiihfffffffeghgfffghhggggfeffffhihhigfffgffeffggfgiihggggffhggfhhhhhhffgfffdefgffhhiggfggegggggfggghgffffffebdddfhhhhffggffhghhfffgfffffgffeVUeeffhghgfggffgffffffffeffgfffeVdffgghffgffffefffedddddefffgffffefgiiiihggfffdeeddcYBXbeffgfffhhffmppijhfffffaVdeffdbbdeffffffhhffmqpnnifffffbUcfiifcceffffgffffffhljnngfffffdeefiifeefigfgffffffffhhgfffffffffffffffffgffffffffffffffffffggfffffffffffffffgffgffgfgffgffgffgffgffgfgffgffg",
      stands: "fbfjfifjfjfkfjfkfjfMfjfkfjfjfjfMfjfjfjfjfjfjfkfMfjfjfjfjfjfjfjfcfcfcfqfbfifsfrfkfcfjfbfcfjfrfbfcfTfcfbfcfcfjfcfjfkfbfcfcfjfbfcfafcfcfUfcfLfEfMfDfFfcfbfMfRfGfEfafcfHfUfbfDfHfMfEfMfcfUfEfMfDfcfcfcfcfjfVfc............f5....fnfafc..U7U-UtUzU7U6Ux......fnfifbfcfcfcfa..fr......jg..fWfY....fPfafU..UcUcUcUcUcUcUcUcUx....fWfcfcfcfcfI................fEfzf4..fafc..UcUcUcUcUcUcUcUcUcU7..fmfUfcfcfbfo..................fEfI..fafc..UcUcUcUcUTPb..UcUcUc..fcfifcfcfcfZ........................fafk..UFUcUcUcPcPcPzPiUcUc..fcfbfcfcfcfYg3gx............iifc....fafcfg..UdUcUcUgPUPDUeUcUcUIfWfafafcfcfigO..kK......m2......U_..fCfE....UcUcUcUcPFPCUcUcUcU4fefifcfcfdfb....................UWUJgdgZ..UcUcUcUcUcUcUcUcUcUcUwfWfbfcfcfcfaf_................esel..fqfc..UcUcUcUcUcUcUcUcUcUcUZfffjfcfkflfYfGf3..fufg......eseqfNfnfafc..UcUcUcUcUcUcUcUcUcUcUAflfbfcfcfcfgfOfI......UyUzUhece2erfPfafc..UUUcUcUcUcUcUcUcUUUc..fcfafcfcfUfgf8f5..........UB..f9f6eYfSfcf_f6....UG..f_f7f5f9f5..fHfhfefcfcfUfUfUfUfUfTfUfQgzfVfUfUfTfVfcfUfUfUfSgzfWfUfUfUfUfTfTfUfbfifcfbfjfjfjfjfjfkfjfggMfkfjfkfjfbfcfkfjfjfigMfmfjfjfjfjfkfjfjfcfafcfcf4eS......fHfE..........f_fifc....fDfA..........fU..fEfffcfefUfdfZ..f9fjf4f1......hlhYf3fPfafc..............hyhsh8..fwfnfbfcfcfcfa..fFfEfdf2f4f0fN..fXfYfdfafcfo..f2fzf0f_fog5g6g_g4..fdfbfcfcfWfZ..fefcfbfOfrfD..hq..fB..fSfUfAf8fGfbfBfPfIf5gCgHgA..fefcfcfcfdfAUlUxfBfWfQfGfw....f4f1..gegZ..fMe8fHfVfcfcf0fcfuf-..flfafcfcfcfgUmUcUyUzVw..f1f4f_f4fN..fyf0..fnf_f5fhfxfffy..f3fZ..fcfRfcfcfcfaUHUcUcUK..f9fGfzf5fbeLf_fifc..fmf-f6frfA..fMekfG....fVfafafcfcfZUvUcUb..fXfLfifHfCfw..fffafc......fN........A7......fffafcfcfdfa......f0fLfA..fHfCfjfjfPfafc..Uy....Z7Ye..AfAcAj....fefbfcfcfVfbfUfSf4fEfA..hl....fRfBfHfafc..UcUcUwZJ....Z0........fWfbfcfcfefRfBfHfQfufo........fl..fXfafc..UcUcUb..fF......Yp....fffcfcfcfdfofXfS..fGfih7jU..f7fM....fSfcfgUMUF..fNfcfu..........fkfafcfcfcfZf1frfzfkfbf7f6f6f7f1fjf4fafcf7f_f0fjfrfrfjf6f8fzfzfsfbfbfcfcfcfMfUfcfcfbfUfTfbfSfNfUfbfcfUfbfMfUfcfbfcfUfTfbfTfVfcfcfUfcfafjfUfUfUfcfUfcfcfTfTfUfbfUfcfUfUfUfcfUfcfTfcfcfTfUfTfbfcfcfcfUfc" },
    "glowfen": { colour: "#577d67", wide: 14, roads: "M-250 0L250 0M0 -250L0 -191L3 -177L7 -167L13 -155L41 -113L53 -93L59 -77L62 -62L62 62L61 71L57 83L51 97L41 113L18 147L9 163L4 174L0 191L0 250", low: 0, step: 0.48,
      tops: "SDDSFESDSDDSFESCCSFESEESDSEESDDSDJMNOOMKKJLNOOLEFOONLKJJIILLKKKDDJMOOOMKKKMNOOL__OONLKKJJILLLKKDSJMNOOLJKKKLKKMEFOOONLJJJJJLLLLSDILNOOLKLJJIIIICCKNNNLJKLMLMNLLEELMOONNNNKIGGEDCCEHJJIJKMMMMNMMESOPPPPOPPKFECBBCCCCCEHIJMNMLLMMSFOQQPPPPNICBBBBCCCCBBDEHMNLLLKLESOQQNNNMHDBBBBQBCCCWBCBDJMLJJJJSEMPOLKKHDBQBQQPBBZCCSTBBGJKKKJIDDIKKJJHFBBKMVQZWBZCCBBBBEIJKKIIDSKLLKIFCXSBOWBYWJVUCCBBBCFJLMIISEKLMKFBBVSBBBWBJJBCCCBBBBCIMMJIDEMMKIEBBRBBWBYCBBBCCCBBBBBILMMLDSMMKHDBBQBQQBSBEBBOCYBBBWBGJMMLSBD_EBCCCCCOCCFHIIJFCXCCCRCCDD_EBCE_ECCCCCCCRRFHIIHFCCCTXCCCEE_EBSPOPLFBZSBQSUBEBDCTOYBXZBBHNOMKSFPPOLFDYSBPOBBBBEBCCUUYbBCIPQMKDFPPPMHEBCCBaYBCEENOCCCTWBEKPPMJDSOPONJFBCBBXWYYBBORCVBQTRELPPMKSENPPNMHCBOBBBYZBBCCCbSXBBGMPOLJDEOOONMJGDBBTBOMBBCQNBBbCGLOQOLIDSNNMLMLJHDBTVBBBCCVSSBUFLPQQPJJSEMLKKMMKLHCBbYBCCCCBBCEJNPPPPKJDSKKLNLMOOJGEECCCCCCDEIMMNNNNMMMSDLLLNOPQPMJIGIHCCFFHKLMOOOMLMQQFELLLOPPQPMKLMMNEEKKMMNNNOONLNQQFSKLLMNNNNMKNOONEENNMMNNNNONJNPQSDKKKJLMKKJJOPQN__NNMMKMMMNOONMNFDIIJIKKJJJJNPPODDMMKJJKMMNOONMMESDDSDDSDSDESFFSBBSDDSDDSESEFSEES",
      stands: "AbAMAMAMAMAMAMAMAMAMAMAMAMAMAMAMBjAMAMAMAMAMAMAMAMAMAMAMAMAMAMAcBbDAEAHCNlNyFHFFGBFFFBHCOrIPEHBcATOtOyJNGFGEFHFBFMEBGDGGFGGFDHBcBbFILTMgOjK2IPIzKbJMJqMbMaJ7LaAdAiOWNWLcKsKbJcIdIMHcKjLbJcJbFfBcBbFYJqKoNVKFJcIaJiJlJkJsJbJiJ5BcArOOOtOjKFKjJbJcJcHcJcJjKcJTGnBcBcEQITMkMgMcJbJbKcJcJbHcHjD9C_AcAbDoG4J4KrI0IdJcKbKIJVJYKHLbF3BcBbEAKcMSNcMcKMKSMcG_HcD-C7B6BfBcBLBqB4C4FsE4JbJkKbLbKVKaLkKLGHBcBbNcNNPUOcNUObPcLXE3DkBuBcBcBcBaCcBcBcBcBrC4E6F5KQMUKOKTKUKyG_BcBbN1QcNvNwOsPbJ-F_B-BbBcBbBUBcBcCcCbBcBcBcBjB7B4F4NjKbJbJvJbFfBcBbNcQcPbKmK-KqE_B-BcBcBbBlBcBcBZBZCcBeBeBcCbBcBjD4H4JOJcH0IoFnBcBbF4K6LdKcKbFnCvBcBcBUBcBcBcBcBcBbCMCcBcBcBdBcBbCgFwKcIFHWGoEXBcBbEYJbJcJbGkD_CtBcBcBcBcBcBcBWBcBcBcCcBWBcBcBcBjBpDoIcJ5IdHcEnBcBbFIKbJFH9FdBuBcBhBcBcBcBrBcBUBTBUBbBzCcBcBcBcBcBcBxEgJbIHHbE3BcBbGYKcMbHVBfBcBcBjBcBcBcBcBcBcBaB2BcBcCcBcBcBcBcBcBcCwLjJXIUEXBcBbGgKUI3EvBvBcBcBVBcBcBTBcBiBcBcBcBcBcCcBcBcBcBcBcBcCgH4KbKLEHBcAZD4LVD-C_BdBcBcBaBcBkBcBcBUBcBcBcBcBbCcBnBcBcBcBWBcBgE4F4MWE_AeBcBcArBUBbBEBEBEBEBECjBEBEBADABUBDCHCPCcCcCjClCjClBDBdBcAiArAjAiBcBUAUAdAbBzCcB7CbB7CcB7CbB4C9BsBqC8B7CcCcCcCdCbCdCbBdAcAdAMBcAaAZP2OsM3DHBOBcBaBcBUBbBcBTBcBcBcBcBcBjCcBFBbBbBjBkBcCAFAMvKtEfAeBbPOOUK3GuCHBUBcBcBcBbBcBbBcBcBcBcBcBcCcBcBcBjBcBcBcCgKQNXKdF3BcBbOmPbLPGGFUBOBbCcBbBcBTCcBiBUBjBcBcBbCcBcCcBcBdBSBhEAKQN9KNE_BcBbN2OcObKOFHBfBcBcBcBcBbBXBaBcBbBcBcBZCcBdBcBcBLBcBoGgOUMNKsFHBcBbMkOiMvLcHHBHBcBcBdBcBcBbBcBcBcBcBcCcCbBpBcBcBcBcBYHANgMXJmFPBcBbNdNbL3LzKcEHBHBcBcBcBFBcBbBcBcBcBJCcBcBcBcBgBcBJEAKKOMK_IWEXBcBbHwJ3KzKcJHIUFOCHBcBcBcBcBcBcBcBbCcB0BdBKBcBcBIEAIAPbPcKPIbFfBcBbG4JWJkJbKxLcJNFHBGBcBcBRBcBcBcCjCbBcBcBcBcBCDAIAPcMfNgK-HbEnBcBbGgKbKUJCJVKbLBJfEHBGDbBPBcBcBaCcBcBcBJBCCBEBJTMbL0NbKrKbIGFnBcBbFIJLKbMbKELAQcM_HHFEEGDFCDCNBZCbBDBADCFJGAMcM7MZNbLbInIYLAIGBcBbGYKkKcLwOcNhQcMeKlIbIEHDIAJBAcAbFAGNHCJANcMTMTNaObJ_I7I4QcQZBcBbFgJAI_IxKwMjJ0NcJdIaLQNaNdNZBUBTMdKGMTJ-K4MuM7KpObJUJcJZM0OxBcBbFYJjIcIbJbLeJUHyIrIbJwNBOMNiAdAZMVMyKkInIoKbMcMbNcKHKDKKLcMxBcBbD4E9E_HUE4F6E8E8E8F9F5OLOOE_BUAbE4F_F7F5E6F8F4G8MUNLONKsG7E_BcAjBcBcBcBcBbBcBcBcBcBcBjBjBbAzAUATBcBcBjBbBcBcBcBcBbBjBjBbBcBcAc" },
    "mossgate": { colour: "#78794d", wide: 13, roads: "M0 -250L1 -233L12 -182L15 -148L14 -123L6 -79L0 -43L7 -42L18 -39L25 -35L30 -30L35 -25L39 -18L43 -7L43 0L43 7L39 18L35 25L30 30L25 35L18 39L7 43L0 43L8 77L10 90L11 112L10 141L2 209L0 250M250 0L236 -1L189 -8L174 -8L161 -8L90 2L66 2L43 0L43 7L39 18L35 25L30 30L25 35L18 39L7 43L0 43L-8 42L-20 39L-29 34L-37 29L-43 22L-47 15L-50 8L-50 0L-69 11L-80 16L-90 18L-100 19L-111 19L-135 16L-181 7L-206 4L-234 1L-250 0", low: -58, step: 4.84,
      tops: "ONNONNONONNONNONNONNONNONONNONNONswwvurpnkigebZPOQSWaeghiiiiiifNNvyzzxtspnlihfcTPSTYbfikmnmnnmiNOvz221xtsrnlkidYPQTYbgilnoqrrnjONv02_2zyxspmlhfYRPSXaghilorrrnjNNuy121yyxtqokieaUQRVZeefilprrmjNOtvwxyxyysqojhdaVRQTXabORinopmjONprtsuutxxwmifaXVQPRUWMLRTjmnmjNOopppopqplmwfcZWSPNRSRDTWIIikkiONllmlkklllkjvaXUQPPRRPPSTBHhihfNNhiiihhhhhgfeuWsONQRRSOPLBXbcdaNOdeefgfeeffbaWWtqNrSTTROPPWXZaYONYZbdecccdcZXWTQqNrqUUSQPQTWXXWNNWYabYZaaaXWWTSLNNPqRRSOPOQRUTTNOSXWXYYWWVSSTQLNNKNooQQOOOOPQSPONRRRVXXUUTQPNLLQPLLmNOOPPOOOOPONNOPRRSTRQPPMLNNPmmNmNOPQQPNOPPONOSTSTVXXUTQOMMNKmmnQRQPQQPNQSTTONUUSSXXVVUUPPLNNKMNRRRPPQQPPSUUNNVVTQVVVVUTQOLONMPPRRSSSRROORUUNOUUTRRUVVURPQPOMLPORSSPOQONMPTTONSTTTSRUVQRRQQQNMOPRSRMJIIHGMQQNNTUUTTTTSRTRRSSOMOOPNJHHFFFFJOONOUVVUXXWSTSSSSSNMNOPOIFFGFFGLNNONVWWWXXUSSSSSSPMMMONMHFFFGHILONNOWXYYXWUTSSSRRQNMNOONIGFGJLLNONONXYabbYVUTTTSRQONNPPNHFFILQTRPNNNXZggbZWUUUTSRPQONPPLFFGIMTbURNNOYZihaYWUTSTTRPPOOQQQLIKLMSUURNONYZaaZXWUTTUUTRPPPRSSSQPOOPQRRMNNXYYYYWVUSTUUTRNNPRSSSQPOOOOPNMNONNONNONONNONNONNONNONNONONNONNO",
      stands: "MbMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMNjMMMMMMMMMMMMMMMMMMMMMMMMMMMMMcNb............................NcNT............................NcNb................la..........NdNa..........hW................NcNb......26............iuhl....NHNL..........il..mP....r8nnng..NcNb....2X2yyO............iT......ODNm..................rcrY....NcNb....yIx2..xmxb................PCNd..........BjO6....rG......NcNb..............l_k6............RcN3OA......B7AKOcT9....oB....NcNb..............kekclb..........P-N_Nq......BEA-..A5TR........NcNb....me..........lrlC..eZ......O8NnNUR8RzBlBaBM..BjBj........NcNb....................eneg......NrMjNPNaMtBHBE..BkBbBK........NcNb........hCfw......fP..........M5NNNgNa..NEMSBPBbBbBIY_......NcNb......ei........dB..Z6........LjMr....QlSMNGNZ..AE....YvaE..NcNb........dQcecX..a6..ZCWN....K3Kx..O8..RzRq..MnMo............NcNb........XWYr......XQ..WCK_KlKsKcKp..O_OyO4QoNvNgOnOgO4......NcMZ..R4....YbXwR2UdVYQ6..TKKNKFKWK7KUKpOcOFOYOvNGOZOLO4O-O4N_N_MeNcNkMzNwO5..TzRh........K3KyKkKRKFKPKqKwLwMoNZO4OPOXNcNbNvNkMjMiNcNUMLNQOJPARiQkOvN2M_MNKXKrKLKhKeKNKKKILIMQNJOAPqOVNrN4NPNcNcMaMZ......PYTI..PEOXNPMPLM..KcKiKdKaKfKR....QyOcOjQANHNkNJ......MeNb......P1P4XI..VlU3RLPUL3LqKUKUKLKL..RXRwPPOcObQpO2NCN5......NcNb......PXPZU5QfQb..RUP1LPLa..KOKL....PnQ-Q4QSQH..ONNpNa..T2..NcNb..S-SrQSPGPYR7..RHQUOZ..LCLdKNKBPCO9..QdQI..................NcNb..SJTa..RnRYRZRs..QbOfOZ....LGLFNUOF......H_H4F7F6FcFKF5....NcNb..TEUkS3SpSbRFRDR7R4Q_Q4RP..MfMcM7OEPgHvHoE8F_FeFTEjFlFBN9N7NcNb....UG..X0....RsRaRbQHQARzN3MkMcMbM4N8....FhFwFWFcFoFF..NdMjNcNb....Wa..U0U_U4RcRcRURcQ8RrMfMbMcMcMjMy..FnFiFSFrESFE....NlNcNcNb..XfXQ..VEUWUBRNRdRrRTQFQ5..MUMcMMMANB..FXFjF6FA........NkNbNcNb............UcT9RORLSj..QlP7MHMFMAO4Ob..FkFLFUAb........NPNjNcNbXnYRb7bN......T3T0UJR-R4PuPkNHNHNlN4Oq..FGFIEc......U_..RgNWNcNb..YibLbh....Vc..S0RXRD..PHOXN-N6NHNA......EL........Td....MrNcNb..YzZiZz....VdTXR_RCU_......MlMhN4..S8S6......N8N4Oq......LyNcNb................RHRA........NUMbNo............N8N4N_N-MdMeLBNcMjNjNjNjNjNjNjNjNjNjNjNjNjNjMzMUMUNcNjNjNjNjNjNjNbNbNjNcNcNjNcMc" },
    "nalati": { colour: "#65703e", wide: 13, roads: "M0 -250L-2 -234L-5 -222L-11 -207L-11 -198L-8 -191L6 -175L15 -160L20 -150L21 -142L20 -138L18 -133L2 -118L-12 -103L-17 -96L-21 -88L-20 -81L-17 -74L-3 -53L9 -36L13 -29L13 -25L11 -17L0 0M0 250L2 226L2 218L-5 134L-8 120L-9 114L-8 95L-3 42L0 0M250 0L211 -3L198 -3L156 3L142 4L129 2L104 -4L92 -5L79 -3L50 4L38 5L26 4L0 0M-250 0L-215 -3L-198 -3L-189 -2L-155 5L-140 6L-125 4L-96 -4L-82 -6L-68 -5L-31 2L-21 2L0 0", low: -9, step: 2.75,
      tops: "HEEHEEHEHEEHEEHEEHEEHEEHEHEEHEEHEFIGGHJGGGIGGGGGGGGGGIGGGGJKLHGEEI5-_51xidaZUOGHHHGRVZegbfeo22IEHG5__5zxlicYUQHGHHNSXfgeeYXbz0LHEG474klmmgdZUQNHIIHMYfffZZXYZnIEEIz0vecjhgdbVUPOIJHLXdcfZXXXXaJEHGstrmljkhebYVSPNONIUceYZXXXYcJHEGorrrolddeaYWSOOOMPVacXYZZXcdGEHJehkqmfaZbZYTPJJIOOWZZWYXXXcdJHEJaccgffcYYWVQJIIIKPVZaWXWWadeGEEJTVTcdccYSQSNHHHHIQVYXVVVVdefMEHGQPOONPTVUSRIGHGHGSSRQSUTUbegOHEHXWPONMLOUQJHGGGGGPMMMNNLPVYZMEEIPNMNMMLKKJHHFFFFFHHGGFGGJNOPIEHGIHHJLLLPOIHGFFFEEEFFFFFGGIHHGHEEGEEEFFFFFFFEEFFEEEEEFFFGGFEGFEEFGFEEEEEEEEEEFFFEEFGGGGGGGGGHFEHGGGFEFFKFFFFKLEEEEFGGHIHHHIHGGHEGGGGFGGLKFFFJKEEEEFGIIHGHGIHGGEEGGFFEGGJGGFFJKFFFEFIHIHKLLIGGGEHFFEEEFFFFFFFJJEFFGEGGGIMOMJHIGHEFFGFEEFFFFEEFDDFHFFGIGIMOMJHGGEEEFGGLLKKIFEEKKDFFFFGGGHKKKHIGGEHEFFGMMKJKJJJKJDEJFKKGHKJMHHGGGHEDDDDLLKKEJJFDDEIJDKGFFKKMHHFDDEHDBBBHHJIBBBBBBEEGDDDDDBBBEECBDHEDCJJJIIIKKDKJJEEBBBBBBCCFIDDIIEEEDKKJIIIKJEKKKFFBBBIKKCCGIHEIIEHEEKJKKJIKKEIKKIFJKKKLKEEEEJEEEHEFFFEEKKIFFFEEEGKKKKILJFFFFFEEEEEFFFFFEEFFFFEEEEEEEIEFFFFFFEEEEEHEEHEEHEHEEHEEHEEHEEHEEHEHEEHEEH",
      stands: "EbEMEMEMEMEMEMEMEMEMEMEMEMEMEMEMEjEMEMEMEkEMEMEMEMEMEMEMEMEMEMEcEcEAEEEDEEEGEDEGEBEMEEEEEFFcETEdEaEBEDEEEFEEEGEBEMECEEEFEGFTEHEcEbFi......................GPGAENEJGHFc......a9a4Z9..X7......EfEcEbEQ..................SR..GHGAEGEAHcGD......aPZTX3XsXbXcXo..EdEcEcEQ......c1c4..............GXFFHUHHGcG4....ZTacXuXcXcXcXc..E3EcEbEY......cccacRd5............HBIFHXGnFw....ZbZ7XdXbXdXbXc..EWEcEbEo......cHcDesdC............IHIcIHGHGB....YvW_XjXbXbXcXbXAEPEcEbEg..idiY....VvUr..........J_IqIWIbGXGQO7..WvWfWoXaXcXbXMXAEXEcEbEo............TW..........I9I_IjIbIY..OD..UiWQWbWkV_V6Vg..EnEcEbEA..............RPRhPj..H_H_HjH_H0H6JQPEP4VVV8VzV7V9VbWA..EXEbEbEQP_O_O5..........PUQE..G-HbHiH5HqGyLFLYPi..VEVTUUVTVA....EnEcEcEIPnOfOcNfM3L3L9......IHGuG4G8G4G6F6..NTOg................EdEcEbFc..PfOHNvM_LmKnK3J7..H7GXF5FkFzFjFh............Gz........EWEcEcEg......NPMfLvK3KvJnIXGXF_FqFcFkF4E_E7E2E9EbEjEpEqExI9....EeEcEZE4E9E7E4F7F8F4F_F5IPHnHLEsE0E0EsE8EbEbEBEOEDEDEYFbFcFgE5F9EXEeEcEiEpEjEjEjEjEcEbEjEcEcEcEhErEcEqEbEbEbEbEbFbFbFbFsFkEkEkEtEjEaEcEUENELELEbEbEcEcEbETEtEqEzEcEcEbEbEbETEDEFFMFcFbFUFMEGEFENEMEcEcEQGlEGFcEVEpEAFCE2EJEcEGECEbEcEZEcEjEQFIGYGUGAGUGaGrGSGUGTEnEeEbFcGUGVE-EWEAFIFxEWEZEwFlFaElEcEZEbEUEQFjGpHuGcGcGcGcGYGlGbEdEcEbEQE2E_EcEjFIF_FkGKEPEbEIE7E-EUEREbEjEwFQGrG8GNGA..GGGcGbGcEdEcEbFcD_C8EKEdFkEpFrFTE_EsEyEsEcDbEAEbEjEjE4GcGcGjM3MbM5GGGbG8EeEcEcEwDuDEE8EkE1D6E6E0EcEcEcEbDcDbEcEaEbEOEQHsGeGi..McMAGnGTGcEPEcEcEjDEDCEFEHEHDCD1DwEcEbEbDPDcDbD4EdEcEzEQF4FeFbF4..G8FjG4GjEXEcEcDkErFKFCGAJGJ3D7D8D4EbEbEAD6DcDoD_D_DpFQFbGQGVFbFfFbFdFbGUEfEcEcBeBaBcBdBkBzB6B0BrB2BwBmBhBxB4DdDlD1DiDzD5DwB9B6B7FUFRBfBbB5EcEcBVBcB-B1BsBUBEBjBsB1BzByBEBTBBBcBlBrBkBrBmBcBkBUBEBeBnBbBUBBEcEbBWBYBSBOBI..BeBFBGBGBMBMBcBOBZBUBzBKBkBaBEBUBkBUBkBVBLCACiDaEcEcDeDcDY....BvBZHL..DjDcDAJVDvBKBWBkBCBcBjBLBABbBUBdDiDTDPDUDQEcEcDHDCDOEZE6BXBKBCEUEEDFDTE7EuEVEjEoBGBDErK2EuBPBHBCEdEGDGDFDjEcEbEYEEEdEcEcEcFbFjFpFyEvEcEcEcEVESErEZEeEcEoFcFbFcFWFcEbEwD_DyEcEcE4E9E_E4E3EcEjExE8E9E_EUEbEkEUEbEcEUEsEiE5E9ExE8FcE0ErEeDdDJEcEjEcEcEcEcEcEcEcEcEcEcEbEcEcEUEUETEcEUEcEcEcEcEcEbEcEcEcEcEUEUEc" },
    "pine-hollow": { colour: "#6d7b4d", wide: 12, roads: "M0 -250L-1 -206L0 -174L-1 -146L0 -114L-5 -76L-17 -70L-40 -64L-51 -59L-81 -33L-84 -27L-81 13L-84 36L-84 44L-82 51L-78 56L-72 61L-45 73L-38 75L-4 79L7 95L9 101L8 112L-1 150L-5 184L0 228L0 250M-250 0L-180 6L-127 0L-82 0L-84 -27L-81 -33L-51 -59L-40 -64L-17 -70L-11 -72L-5 -76L8 -86L15 -90L21 -89L32 -78L37 -73L50 -68L66 -65L73 -61L77 -56L79 -49L81 -34L84 -27L96 -15L96 -8L87 5L99 -2L104 -3L109 -4L126 -3L146 0L250 0", low: -2, step: 3.87,
      tops: "DBCDCCDCDCCDCCDBBDBBDCCDCDCCDCCDBIMKLMLMLNKKILLLdbJILQRRSSTUUVTCBNNNNNNNOPPNNMLfvueMXbiTUVUUVWTCDMMNNOQtpRRgqiMdvuYLhtscUWVUVVUDBLNONQv75nTsuqLJYaLLgutjUUSUVVUCCHQSUTt64lfxyjNNIhmhZhhOUUSUUUTCDORWZcfmgoilngNMMotmMNOONQSTUVUDCORScfgez4zNONLLMjoiMVkkIdfaUSSCDOPRUbddx3zNOOLKLdYNOhutartkTTQDBHNPxyjddojYbZLLeroNOaqoaqtnUUSCBIMNy0naZXSltqllmtrjZiVYJehbTTPCDJNMjnlbWSSltpwwJrstktpONgjPNOJDBLLMNovkOInrdLv__3rOkqnOLvyoOKJBCLMNNirkOMps1z5-91pK0jMONvxkpoJBDJMNhphMNMk11-98889y0jjNLgdbtsJDCJKLkroNKMtsr99889_yyjkcJLLMghDBBJJJchXONZut_-888995kwygJnpeLLHCDLLMJEEOgtuk54-899_5cxzgJstjlbKDCLNNNEDNmvsd54-8-1NJLnbMOjlwxjLCBLMgiKMMclkjMKxwn22NlmMMMOXstZJCDKNtxdfngOOkuhyropMkwxeMLNMNNNNDBKMnvekspONqwqmwupklyxgZcaMNMNNCBKKLNNfgdNNhibkplNONmliqqaMMLMKCDLNMLLNONLMMHMNJLMNgocfrrggMONNDBJLMMMLMMLBBHLLKfhKrtpMgirrYNOOCDJMMNNLZLHBaWYJeuudnqbnscimNOOLDBJMOLLWuuabnpgKbtrbNYNwynOONPNNCCMMOKMcuvdmxwiOLdfeNOMuvhMOOONMCDMMIIJMabYjywbPKgyxhOONMNLLONNLDBCLMLMONNMNhmPPNdwwfONNMMONOOOKCBCHMGMLLMMJGJPPEMPNOKLHMMLNNLKEBDBBDCCDCDCBDCCDCCDCCDCCDCDCCDCBD",
      stands: "BbBMBMBMBMBMBMBMBMBMBMBMBMBMBMBMBjBMBMBMBMBMBMBMBMBMBMBMBMBMBMBcBbD0CaCkCaDbDg..DiDn..DmDsDvCFBdBaCDBEBE......................BcBbCi..........................................................BcBbCy..........................................................BcBbCI..........................CN..............................BcBb........................Dz..CGCa............................BcBb............................DOCC..............C2Ci..........BcBb............................CeCg..............Ck............BcBbC8..........................CmCg..............CT............BcBbCI..........................CeCg............E2..............BcBbCA..........................CGCA............................BcBbCI..............D7..........................................BcBbCQ............DXDcDo................CcCQ........CC........C_BcBbDc........................................................CHBcBZDV..D5......................6r..................Ch........DTBeBcBh..Bw......D9D2Dy..........6c........D3DbDzD0D1DlC3C3B_..BjBiBbBTBLCQCYDZEbDF........................DN......DNDBCPCHBPBMBMBcBZDE....E_DbDtDo..............................DGCp..........DiBeBbCy....DfDcDcEo......Eb......................C8CA..........DLBcBbCi......DMDL........EeE1Ew..................Ca............DiBcBbCY........................................C5..............DKBcBbCo........................................................DDBcBbC4..................EWEkEa....Dz..........................DBBcBbCo................B_EXER....CmCi..........................DJBcBbCA..............BuBUBcBjB4..CuCgBkBQ......................DjBcBbCA........DO....BbBbBbBbBcBYCN..................L3..........BcBbC5............BPBeBb....BD..C0..............................BcBbCV......A-Aq......BC........Bu........DD..................DiBcBcB6A9AsAVAD..................BmBp..........................DaBcBbBBAID_......................BeBh..........................DbBcBbB4C7DPDODQDTDX..CnC9CoDI....BdBa........DSDMDY..DMDU..DUCjB_BcBjBcBcBjBjBjBjBjBjBjBcBjBjBjBzBUBTBkBjBjBjBjBcBbBjBjBjBjBjBcBcBc" },
    "signal-dunes": { colour: "#856c57", wide: 12, roads: "M0 -250L0 -240L0 -234L-19 -184L-25 -161L-27 -146L-28 -131L-27 -121L-25 -106L-20 -87L-13 -75L-3 -65L31 -38L39 -29L45 -19L50 -8L53 4L54 14L53 28L48 45L38 67L23 91L19 102L12 151L9 169L5 179L-6 195L-12 210L-13 215L-12 220L-7 233L0 242L1 246L0 250M-250 0L-239 0L-229 1L-205 8L-179 17L-167 20L-153 20L-133 17L-108 11L-97 7L-90 3L-82 -3L-69 -19L-62 -26L-46 -40L-38 -45L-28 -49L-18 -52L-8 -53L2 -52L11 -50L30 -43L47 -32L64 -16L72 -10L88 -2L99 2L107 2L114 1L126 -3L142 -10L147 -11L157 -10L173 -5L188 -2L220 -2L240 0L250 0", low: -15, step: 3.42,
      tops: "HFFHFFHFHFFHFFHFFHFFHFFHFHFFHFFHFFGGGGGGGGGGFHFIIHGFFFFFFFEFFGGFFGGGGGGGGGJMMIGIIIJFFGJSSIGEFFGFHHHGGGFGGJPPMHFFJKKFHKctpkMGEFFHFHHGHFFGHPPPGFEFJKJFIjz5zqoHEFFFFGGGFKIFHPPPEEEFIJJFJu0_zsoIEFFFHGGGGKJGDEDDDDDFHJJGJovvrqiIEFFHFGJLKHGHFDDDCDDFHJJGIflpnhbHEFFFHILLLIDGGDDDCDDFGIHGGJejjdIFFGFHGILLKHEDNEDDEFDDECDDEGHIIHFEFGFFGILLJFEDFHFDDECCCDCDDDEEEETTTTGFHIKKFEEEHIFDCCCCCDSSGDWWWWTTTTQHFHGGEEEFHIDCDCCCCDSSHLWdfWVWWTPFFGGFFDEFGDDCDCCDCCKGDLWffWWWWTQFHGGGFDDDDDDDCJKILCCCDCWWYXTTTQQHFIIFEEDCDDCCCLLIORDCCDDDQLRRQQPFFIIEEDDCCCCCDFEGNRPCCDDRRRSUUPIFHGGFEDCCCDDCCFFFDDDCCDDRRSUXVUUHGNNLHDDDDEEECCEEDCCDCDDRRTUXXUUFGNNLHDDDFJJEEDCDDCCDEECRRUUVXUUFHNNKHGGGHKMLHGEDCCCDEECRRSUUUUUHGKMPPONLKPMMKIHDCCCBCBCHRPUUUUEFGNPQTUTPNPPNMKHDCCCCBBBBBBBBBAEFHPQSUVVSQOLNMKGDCCCCBCBBBBBBBBEHGPSTTUUTSPLKLJEDCDCDBBABBBBBBBEFHPSTSSTTSPLIGFEDDDDCBCDCBKLBBBEHGPRRRSSRSPLIJIHEEDEECDDCBCCBBBEFGPRROYYOOLHKLLJFEFFGCDEEEBBBBBEFHPQQOKKIGHKLNOMFFGHGBBCBBBBBBBEHFNOMGGFGHILMNOMIIGHHBBBBBBBBBBEFFFGGFGFGHILLKHGIIGHHEEEEEEEEEEFFHFFHFFHFHGGHFFHFFHGGHFFHFHFFHFFH",
      stands: "FbFjFMFMFjFkFjFMFMFMFjFMFjFMFkFMFjFMFjFkFMFMFMFjFjFjFMFMFjFMFjFcFcFcFTFBF3FgFsFHFJFVFBFPFbFQFjFcFiFHFcEvD-DwEpEiEmEsDtD4FCFTFHFcFcFTFjF4FrFAFTFmF4FdFxFH..F9F4FcFbFwFFDnDFEE........DHDRE4F0FnFcFbFAFPFYFaF_FhFXFhFHP7....E8E4FbFQJ6..DbET............EfD0EjF4FcFbF4FHFAE6E_E6FPE7PnPUPbD7EPEIE5..J6..DSEA............EHDbFGFqFcFbGcGAFvFUEHDbD5EVDlD5D8DvC6D6D4I_I4JYDg................DkEoFCFcFcFoF4FGElE0D5ClCjC4CsC6C4CDDrDoH8Hg..EY................DVD4F1FcFcFCFhGA..DfDrD8CbCZCGCfCiCjDjDQHlJn..Da..............E0DGDAFbFcFbFA..Li..D_CsD4CHCbDQCPCLCTCjC4GOC-CwC0D4..........E_DvDYFMFaFcFbI1..LF..E2CdDjDpCdDoCHCDCeCjClC4CjC4CGCxD4........D0DoF0FfFXFcFbI1J5LaE0EOCeChDoEID2C_CbCfCcCxCiBHBbCwCTC5C6C9D4DxDQDQFFFaFfFcFbIOF_FkEkEpCWCBDAHEC9CfCpCvCcCbCjCgBUCJCgCnCoCHCHDATcTET5TwF0FcFbFQFbEnD_D7CGDAHeC3C5CjCUC_CcCjCbCwCIC_CoCWWWWLWVTHTbTiTvTjF6FcFbFYFUE6DnDbDHCuCqCHCUCoCuCcCcCbCbCbCbCdCQClWPWaWcWbTMTZTjQvFcFcFZF4GuE2DPC_C5DzCPCjC4CdCcCLCDBfBtCMCcCcCwCjCID7WTE8RCE3EhPtFcFaFcFcFvEPD-CHCdCzCxCPCICbB3JdJgBb..BjCjCbCbCYDoDcDZEbEhEiEgFsFjFiFcFUE3EnDvC_CrCiCbCcCbCbBcBcB3BCBbBcCcCrC6DbDaDbRbEFEDEEEAFUFcFaFcFAEWEZC2CfCcCbCbCKCbCABVBbBdBlBkBcCcCbCECSCwDaRcQJUeUlUTEHESFeFbFIFF....BCDdCdCJDICFCFBHBOBjBjBbBZCcCQCyCwC8DQRmRdUbUqUeUDELFcFbNnNY..DvDlDjCVC4DQ....DECOBHBFBjCVCcCABTCSCeRlQpRpUWUlUbUTFdFcFb....GxDXDTDbCG..........CHCcCXBACbCNCN..AsAbBoReB9UjUVUFUbC6FcFbGYFT................Mo....CFCeCcCbBzAvAfAaBbBbAmAcAjA1B_AbCqFcFb....................N0......CHCcCbBgB_ArAbAcAcAcAbAcAjAiAbCKFcFb........Vk................D3CmCbCjBYBfAcAjAcAaAbBcAcAcAdAcCaFcFb....TfTZ..TWTg..........D7CaCFCUCZBhBfBbAbAcAbAkBbBcAjAUAcCSFcFbP_..TE................DcDYCTDTCFCDCBC5BUAUALAcAcArAsAcAbBcCaFcFbOX........................DFDEDGCMCHCCBcAcAcAbAbAcAbAbAbBcCiFcFbPHQhRR........E7F4....Ki..EXEGEFDFDI..BcBrAcAMAbBcAbAbAbBcCiFcFb..Pd..F5FtFoEPEKFA......OpFHFCEFGiEBGSBbBcBcBbBbBcBcBcBcAcCiFcFbF4F4FVFwFHFcFoGIH4..LrMgG-FtFkFbFwGYHqAcAbBbBbBcBcAcAbAcAbC6FcFcFbFbF_FTF4FcF6HNHI....F8F4FGFUFbFoGI..CTCUCUCTCVCSCVCSCUCRCCFcFjFcFcFcFcFbFcFcFbFjFjFjFcFbFUFUFUFcFcFbFjFjFjFjFjFjFjFjFjFjFjFc" },
    "sky-reach": { colour: "#8c7b67", wide: 13.6, roads: "M-250 0L-226 0L-214 2L-205 5L-195 12L-164 43L-157 48L-148 51L-127 57L-97 57L-75 59L-48 66L-42 66L-30 64L-22 61L-17 58L-13 51L2 21L7 15L13 10L24 5L48 3L84 3L158 0L250 0M0 -250L0 -220L2 -210L5 -203L15 -188L38 -163L60 -142L70 -130L81 -113L88 -97L93 -84L94 -72L93 -56L91 -38L86 -21L77 2L71 21L69 32L68 54L64 76L58 91L46 114L5 201L1 220L0 232L0 250", low: -194, step: 6.75,
      tops: "eddeddededdeddeddeddeddededdeddeddddddddddddddddddddddddddddddddddGwv.HH....KKfffd..TUUT...32.ddedxyyxHHQRR.KKfffe.66UUTP.3532deddyyyxGeffTHIJddfge676f3v34653ddddxyyyfgggT.10.dgfd67734433443ddedxyxxeghfR111.Bdff6663443G32.dedd.uvffggee122BCCffggg333xfe..dded.uuffefef122QCCCgggfevwvffe.dedd.ttsgggef011xxhhhgdgePffggf.dddd.ttthhg0000yxxiikjggPQfggfyydded.ttghhgz220zxwhuuigfgddfffyyxedd..fgghgz220zpiuvuigggdeedeyydddd..Dfghgfyxpp-__9higggddddee.ddedeedfefeffop9_99_9fggdddddeeddeddffdeeffhffo9_99_9dddgfdggrrfddddffegdgfhgfe9-_--9dddgfdgrrrrddedddgegegggfee9__9knfgffeerssuredd...gfffffffgdffdffegffeessuurdddtuu.gdff01fgffffffffgggessssrde666uu.dd211ggdeffffdeggg444srred666ut.K3442edddeefddJeee454FFddd666.cd24552eed..gegcccIe455..dded..21e23542efdFefgeeeedeuuuutdedd..21ex3432eecGeffeeeeedeeuutdded.455exyxdfdddGfgedeeeddffy00dedd45664wx0IHGGdgfgddeedMML0110dddd57564.C13332dfegd...LLLK0231dded5773LKIF3333eefe........0111dedd..KLLL..3433effe........000xdddddddddddd333dddddddddddddddddddeddeddededdeddeddeddeddededdedde",
      stands: "dbdMdMdMdMdMdMdMdMdMdMdMdMdMdMdMdjdMdMdMdMdMdMdMdMdMdMdMdMdMdMdcdb............................dcdh............................dcdb..........G1Hw........K_KsJydedZd4......T5TlT4............cadcdb....x-wS..GSGcEnEgEh..I8JWJJdWdZdQ....TkTBTfPfPZ..2k..3S..cadcdb..GJxGxHwr....esRFRa..HQIX..dcdb....6e6BTETF........3r....cqdcdb..xHx3xlxDe9....RfRa..18......B8didp6c6LfGfJ3MvFv7Fq2M3w..cSdcdb....xXxA..eNeS........1U18..BfBadddq..fjfPfY3y..vEGd2D....cqdcdb..........fre3ed..Rj1N1V1T..BDBvBhBodifGfkfcv3vw..FI......cKdcdb....t3tw..S1RqfxePesfi1i1T..BmByBHBidUdp..egvHvAfufjf0....cadcdb......s7fbRNRACVQyfberf_fLxtg9g7gRgfgqdc....P2OifVfbf9....cadcdb....sks6gdgbgHfUfgeFeBzwfDxZgNgzhNhBgudNdZ..PZPcfkf8fpytyzc6dcdb......gvgZgwgqfjgpzbzHzmoXgXgIg8uyg_hndPdb..PCdcdbd4..yfyNcidcdb......D-fnf6gngFfozkzkzNoTgkghgEuegrhH..dbdkd2dyd0dh......c6dcdb......DXDee5gvgpfQ..o1o8oDgF98hHgJgd..dvdTdcdMdzdLdI......cadcdc........d7NONIe7efeaeoovog9l9c9c9h....dedRdFdcdLdE..d_d-d6cydedkdkdzdzd5dD..e7eI..eGeF..9f9c9U9c9bd7d7dcd7d7dzdzdzdzdzdbdzdjdidcdMdMdMdbdxdeecei..eNebeRe-a59c9c9RdUdUdbdUdMdMdMdMdKrfrjdMdUdcdZ......dHdbdxdddYeCeCeaeR..d0dp9NeH..dOdJ..emever..rPrJrar_r4dedb........dHdbdrd7dndqdzeT..dadpdJZcZQdldbeceHeWe7F2rEszsUrlrodcdb..t-t7......dEdUdUdUdadcdidcdJ..ZFdXdkd2eceSefeEeQFwr0rmrZ..dcdb..tGtKuUuY..KnKyKsLg......dndbdjd9dvdcdFeGe7ezfTFO..rWE6rEc6dcdb..6E6DuU......KC2S2zdedtdodw..dEdVdudaG-GoHwHd..494E......cqdcdb..6B6C....d_d42y3c2SdP..dO........dcdAHMGAHIHUdvdg4ct4....cKdcdb......1b..dcdc2L2Y2ud7....F9Fx..duda..djc5dd..dddUdwtAtzt5cadcdb......1D..djdedkdyd9dkdK..FUFwdudbH3HpcHcA..L9LydydydQtbtRcSdcdb............d6x8..dFdQ..dbFlFUdndTHHHAdI..c6LEL7L7dD....0qcadcdb....5X5Q4ndHdM..ybHyEa....ds..dcdA........LvL5L2LR020o0V..cidcdb....4o4y........Dh2a3p21....d3db............LCLB..0F0Q06..cidcdb....4e4CKqKTKw....3_3b3m3gdXdedhda................0l0_07....dcdb........KSKFKI....203w3p..dPdedh....................0N0B..cydcdbcXcQcWcTcUcTcVcTcWcR3KcScTcUdfdZcXcTcQcTcUcU..cWcScVcRcUcUcCdcdjdjdjdjdjdjdjdjdjdjdjdjdjdjdzdUdjdkdjdjdjdjdjdjdjdjdjdjdjdjdjdc" },
    "village": { colour: "#6b7143", wide: 12, roads: "M0 -250L0 0L3 40L-4 110L3 180L0 250M-250 0L-180 -4L-105 6L-45 -2L45 2L110 -6L180 5L240 0L250 0", low: -2, step: 0.33,
      tops: "gIJgJIgIgHHgJKgHHgHJgJIgJgLKgJJgJPPOONMJKHHHQRKHHIKLLLMNQSTTROOJJQbcUeeQSZSMSbV88HKPPSQjibafbPOJgRYcUaeYeadINXKHHHIIIMPwvsutScSgKSZZUSbjjfaJMNKHHHHIHcos2730ccVLKRVqTlkmhbJIKMKHHHHGLQq0571xmdXMgRyuqlQNXJJKLLJHHHhINSsxz130kjXgJONgnhdNNPPMLMJHHHbbliXxxy0giYXLgMSkiheNVaaUPLIHHHLRpprWZxvbbXVgJNQUbaGNY7-YQMKHHHNSlrneUVVVYaRKJNRcMZbMXm5YPNKHHHXbcScOOPOQkaTKgLNOMNlkkXYWQPKHHHUYXLKKJJaelYPgIKJUelmnjWVUSQKHHHIIHGGHHJIJgbLIIKSVQQRTTTmoPMYdbYOKKKEEFGFFGIHHgKWPPNPQRePPYdcbdYYMMMaHIHHHJKHgHH8HHHIJJKJIcbededdHKKHHHIVHH8HHHH8IIIHIpeHHHdUbdecHHqlieHHHe8HIgLaUegedohIIiNoXdZbKKXhLMPjisjJgIOssaTROKHIHadMgdbTIHVMOTYlsteMIKUbgbVTOJIHGLPMfKfJGCFKOTYZhhcOJgUu9iaWSOaLKJPNIKHJGEFLPSVsSQRLgKTu70bZlomSMJMMHKHHHFGJQUVWUPRLIJPprylcjuhYQMHHHHHGHHHKOVppaRTQJgMaolWzxlkeUOHHHHHHHHJNQiwsjSSRgHIfbUUx0ykeVNJfHHHHUVWZpyxxsmRRKgJTUTklureZSdnUHHaHHHefzw0xtncUgHKQSQihhlgYMfkbWHbIKdlery0xymbVKILQPRRTUWOMMijifHcLdgolotstwjYRKgLRVYVYUVdmTanlIHMbllgYfotshRROgJNPYoadfUdUYPTU88YgfUbTefbScYQJHJNNOQOOQQQRQPPNIIOTTROOOPPPMJHGHgIJgKJgKgKKgKKgIHgKKgJJgJgJIgHHg",
      stands: "HbHjHMHMHMHMHMHkHMHjHjHkHjHMHjHkHjHjHjHMHkHMHMHMHMHMHMHMHMHMHMHcHcJAMMKEKEJGIGIbILFbFlEpHAKHHcHcHTHcHgLbIGJSKTLVLLMBNDNFLGLFJHHcHcMaLtMOODR6KFEiBjGDL5AxJYPyHdHbHcHcH0AzD2E5OTNZHtKgM0M4InHzKnHcHbLANENUQFOqL1Lq..H7AXAaHxMhHcHbHcHbEPBDEEEAMbOG..PW..SfOUJDKHHcHbNQMjRzTbOXNtKkLMHEIbFNHRMbHcHbHcHcHbEcEwJLNQYq..h1..ZsVbUHNPHcHbNYPiRFRcQkPlKMJpIsIbHcJbKcHeHbHcHbHcDNEAKRSoax..iugkdbdAVHOHHcHbLoPZUsRdM-L1KUKbIbHbIbKbLcHdHbHcHbISGVHIPaVTeGdj..hjdmbgXFPPHcHbLZKV....MKKbMbLjKELTLcKbIHHdHbHcHcHbISKJPRVjYjX4eadvayUnRiOXHcHbMdHODL..I9H8H4LARGOHMELVLbHcHbHcHbHTJASc..UjUsU6W5W6WrUrP8L3HcHcKAKzETE3DsEoHZO4dkXHRPLXJcHcHbHbHbHgScSpRnRkPoP7Q6O7P6UBOEKXHcHbLqHrK3GcEEGMHZOQVwasQfLdHWHcHbHcHbHQ..N_L8NrI7JsJ_IzOcO-OzL3HcHcKbA1KWJFKUKRLoSjUgS-RkOcKcHUHbHcHbHgK4H9D_D5IcHbIcIbMSNOHbJ_HcHkJjAPHwNDOUPdQGScUrScRMPcJeHbHbHcHcHcFlDbBvBiC4FrEyExHsF0HcG7HcHcIFIJIAOdN6QbRiTbScTcN3K3HnHcHbHcHcHbGbBGCOBUDUEbEXEbFrFbAwHcHcHkJjI1I6I7H7J6J7K7J5K7I9HsHcHbHbHaHbHdGcGrGdGrGUFUGbGcGcFRBKHZHeHcHcHcHbHcHcHbHjHjHjHjHcHaHbHcHbHTHjHbHbHkHjHbHbHcHcHcHcHbHbHbHiHcHcHcHcHcHcHbHcHbHbHbHbHbHbHcHcHcHUHcHcHcHUHUHUHcHcHcHcHcHbHaHaHcISEnEoJDKXJcHUHaHcHbHcHsHaHtHUHaHcHaHbIbHMHUHUHDHDIBJCMfIcHUHeHUKUeNQFTuNGMdInF8E0HcHcHcHkHUHdHbHjHbFsA-BiFYMbNAPAWdWTU8LPJcHcHcKIVkXZUVRXMfHOFMEEFcGkGRHMHOHbHcHbHbBnAdAoGQKiNwToXkUcM8N8KOHcHbOYVGdPXHVcPHJHHEIUGFIjIjHwHrHjHUHbHcCXDcBBFwLbOITbRtOkI8KUJlHcHbLwRwb9b_ZcXlQHOPMDMFJVGnHbGbHkHcHbGbGbDcEcFRK4STTTULOWHbLcIPHcHbKgNwVQXoWiYSZAdXVFOHNbGHHcHcHcHcGbEjFpGbFbIbJhPQWTUkOWOsOeKXHcHcIoJ4U_SsRhYggsjabHTHNPHnFrHcHcHcHbHjGbHbGbJCMiST..VfRWRBL6LXHcHcHcK4I7L7N4UxZ4fxenU_N3KcHcGyHbHcHbHcEdFZHcKoOATA..ZjSGPlJZMfHcHcIcH2CpKUNaO7R5W7T_O_N2KcITGbHcHcHkHcGbFbHKMSR4bqg7ZXYURGOjNnHcHcIcKCJiNcOcNkNpPyM_J-KiL_L4IjHbHbHbHUIUHFJQMQNgbjcz..UkYfP8M_HcHcKbHKMYPUNcMLNQPVLdJMJcKaLBINHcHcIbJcLU..HZOVQSUYSvVoUsTkOVK_HcHcLcAeK4PkG_G4OaScKGMMNpKDJ3I4HcHcJUKXKAObLxPqOSWBSlP7PjOURbI1HcHbNcKIK5P1FPGQQsOMPeOVLWNMKGI3HcHbJ4R6PbJVHcPdO0P4P-QMJ-IpF6GcHcHcJ4J9KqM1LrK6L8K7K8L-K_K4K3ItHUHbJoL4N8K_K6K8NbK8OTJ_I2HdFUGbHaHjHcHcHcHcHcHcHcHcHbHcHbHcHcHzHUHUHcHcHjHcHcHcHcHbHcHcHcHcHUHUHc" },
  };
  // </made by tools/map/pictures.ts>
  const menu = window.menu;
  if (!menu?.map || !window.menuWorld) return;

  const CELL = 562.5, HALF = CELL / 2, DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", TOPS = 32;
  /** The roads between zones: as wide, with such a roundabout and such ways in (`zones/roads`). Metres. */
  const ROAD = 14, ROUND = 15, ISLAND = 6.5, GATES = "M-281 0L-249 0M249 0L281 0M0 -281L0 -249M0 249L0 281";
  /** Metres from the middle of the small map to its edge, in the air and on foot. */
  const FAR = 560, NEAR = 300;
  /** CSS pixels that a zone has in the small map's ground. */
  const TILE = 120;
  /** CSS pixels: from here on a zone shows its roads and its name, and from here on a click means a spot and not the zone. */
  const NAMED = 92, EXACT = 48;
  /** CSS pixels: a zone smaller than the first begins to melt into its one colour, and from the second on it is only that.
   *  Thousands of small pictures would be nothing but flickering dots. */
  const MELTS = 110, MELTED = 44;
  /** So many zones the big map shows from left to right when it is first opened, but none smaller than so many CSS pixels. */
  const ACROSS = 7, SMALLEST = 110;
  const NEAREST = 1.7;                                       // CSS pixels for a metre, at most
  const OVER = 25, STEP_DOWN = 2;                            // metres over what stands there, in the air and on foot
  const NEVER_COMES = 60_000;
  const touch = matchMedia("(hover: none) and (pointer: coarse)").matches, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PLAIN = { colour: "#4a5a60", wide: 0, roads: "", low: 0, step: 0, tops: "", stands: "" };

  const make = (tag, className = "", ...inside) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...inside);
    return node;
  };
  const button = (className, label, run, ...inside) => {
    const b = make("button", className, ...inside);
    b.type = "button";
    if (label) b.setAttribute("aria-label", label);
    b.addEventListener("click", run);
    return b;
  };
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const nameOf = (kind) => kind.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  /** Null where the page knows that the file isn't there. */
  const fileAt = (name) => (window.fileAt ? window.fileAt(name) : `./${name}`);

  // ---- the world -----------------------------------------------------------------------------

  const world = () => window.menuWorld.world ?? null;
  /** The number of a cell in the list, or -1 outside. */
  function numberAt(x, z) {
    const w = world();
    return w && Math.abs(x) <= w.half && Math.abs(z) <= w.half ? (z + w.half) * w.side + x + w.half : -1;
  }
  const kindAt = (x, z) => {
    const i = numberAt(x, z), kind = i < 0 ? -1 : world().stands[i];
    return kind < 0 ? null : world().name(kind);
  };
  /** Quarter turns of a cell, anti-clockwise from above. */
  const turnAt = (x, z) => world()?.turns?.[numberAt(x, z)] ?? 0;
  const factsOf = (kind) => (Object.hasOwn(KINDS, kind) ? KINDS[kind] : PLAIN);

  /** Where you are, or null. */
  function here() {
    const at = window.engine2?.place?.() ?? window.menuWorld.place?.() ?? null;
    return at && { x: at.cell[0] * CELL + at.x, z: at.cell[1] * CELL + at.z, cell: at.cell, heading: at.heading ?? 0, onFoot: at.walking || at.riding, people: at.people ?? 1 };
  }

  // ---- the pictures --------------------------------------------------------------------------

  /** For each kind its picture in halves, the largest first. A phone keeps none of the full ones: memory. */
  const pictures = new Map(), LARGEST = touch ? 256 : 512, LEAST = 32;
  /** Counts what has come, so that everybody sees what is out of date. */
  let edition = 0, asked = false;
  async function fetchPictures() {
    if (asked) return;
    asked = true;
    for (const kind of new Set([...world().many.keys()].filter((k) => world().many[k]).map(world().name))) {
      const file = Object.hasOwn(KINDS, kind) && fileAt(`menu/above-${kind}.webp`);
      if (!file) continue;
      const img = new Image();
      img.decoding = "async";
      img.fetchPriority = "low";
      img.src = file;
      if (!await img.decode().then(() => true, () => false)) continue;
      const list = [];
      for (let size = LARGEST, from = img; size >= LEAST; size /= 2) {
        const c = make("canvas"), g = c.getContext("2d");
        c.width = c.height = size;
        g.imageSmoothingQuality = "high";
        g.drawImage(from, 0, 0, size, size);
        list.push(c);
        from = c;
      }
      pictures.set(kind, list);
      edition++;
      await sleep(60);                                       // never two in one frame
    }
  }
  /** Once nothing else is loading: the engine has all it wants, and the loading screen counts nothing any more. */
  async function whenQuiet() {
    const quiet = () => world() && ["running", "done"].includes(window.engine2?.state?.()) && (window.loadingScreen?.progress?.().ready ?? true);
    for (let calm = 0; calm < 3 && !asked; await sleep(1000)) calm = quiet() ? calm + 1 : 0;
    if (!asked) void fetchPictures();
  }

  // ---- drawing land and roads: for both maps ---------------------------------------------------

  /** A view is the world's metres at the upper left corner, pixels for a metre, and its size in pixels. */
  function cellsIn({ left, top, k, w, h }) {
    const side = world().half, from = (v) => Math.max(-side, Math.floor((v + HALF) / CELL)), to = (v) => Math.min(side, Math.floor((v + HALF) / CELL));
    return [from(left), from(top), to(left + w / k), to(top + h / k)];
  }
  /** `shown`: how much there is of the pictures, 0 to 1, over the zones' plain colours. */
  function land(g, view, shown = 1) {
    const { left, top, k } = view, [x0, z0, x1, z1] = cellsIn(view), edge = (c, from) => Math.round((c * CELL - HALF - from) * k);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const kind = kindAt(x, z);
      if (!kind) continue;
      // Whole pixels, so that no line stays open between two zones.
      const ax = edge(x, left), ay = edge(z, top), w = edge(x + 1, left) - ax, h = edge(z + 1, top) - ay, list = pictures.get(kind);
      if (!list || shown < 1) {
        g.globalAlpha = 1;
        g.fillStyle = factsOf(kind).colour;
        g.fillRect(ax, ay, w, h);
      }
      if (!list) continue;
      g.globalAlpha = shown;
      const picture = list.findLast((c) => c.width >= w * 0.9) ?? list[0], turn = turnAt(x, z);
      if (!turn) {
        g.drawImage(picture, ax, ay, w, h);
        continue;
      }
      g.save();
      g.translate(ax + w / 2, ay + h / 2);
      g.rotate(-turn * Math.PI / 2);
      g.drawImage(picture, -w / 2, -h / 2, w, h);
      g.restore();
    }
    g.globalAlpha = 1;
  }
  const paths = new Map();
  function pathOf(kind) {
    if (!paths.has(kind)) paths.set(kind, new Path2D(GATES + factsOf(kind).roads));
    return paths.get(kind);
  }
  /** `ratio`: pixels of the screen for one of the page's. */
  function roads(g, view, ratio) {
    const { left, top, k, w, h } = view, side = world().half, [x0, z0, x1, z1] = cellsIn(view), cell = CELL * k / ratio, near = cell >= NAMED;
    const at = (c, from) => (c * CELL - HALF - from) * k, ends = [at(-side, left), at(-side, top), at(side + 1, left), at(side + 1, top)];
    const lines = new Path2D();
    for (let x = x0; x <= x1 + 1; x++) { lines.moveTo(at(x, left), Math.max(0, ends[1])); lines.lineTo(at(x, left), Math.min(h, ends[3])); }
    for (let z = z0; z <= z1 + 1; z++) { lines.moveTo(Math.max(0, ends[0]), at(z, top)); lines.lineTo(Math.min(w, ends[2]), at(z, top)); }
    g.lineJoin = g.lineCap = "round";
    if (!near) {                                             // only a quiet net
      g.strokeStyle = `rgba(5, 12, 20, ${clamp(cell / 90, 0.16, 0.6)})`;
      g.lineWidth = Math.max(ratio * 0.75, ROAD * k);
      return g.stroke(lines);
    }
    const rim = Math.max(1.5 * ratio, 1.6 * k), wide = Math.max(2 * ratio, ROAD * k), round = ROUND * k;
    for (const [colour, more] of [["rgba(8, 16, 26, .62)", rim], ["#d5dde0", 0]]) {
      g.strokeStyle = g.fillStyle = colour;
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const kind = kindAt(x, z);
        if (!kind) continue;
        g.save();
        g.translate((x * CELL - left) * k, (z * CELL - top) * k);
        g.rotate(-turnAt(x, z) * Math.PI / 2);
        g.scale(k, k);
        g.lineWidth = Math.max(1.4 * ratio / k, factsOf(kind).wide * 0.6) + more / k;
        g.stroke(pathOf(kind));
        g.restore();
      }
      g.lineWidth = wide + more;
      g.stroke(lines);
      g.beginPath();
      for (let z = z0; z <= z1 + 1; z++) for (let x = x0; x <= x1 + 1; x++) {
        g.moveTo(at(x, left) + round, at(z, top));
        g.arc(at(x, left), at(z, top), Math.max(round, wide * 0.8) + more / 2, 0, 7);
      }
      g.fill();
    }
    if (round < 5 * ratio) return;
    g.fillStyle = "#5d7a55";
    g.beginPath();
    for (let z = z0; z <= z1 + 1; z++) for (let x = x0; x <= x1 + 1; x++) {
      g.moveTo(at(x, left), at(z, top));
      g.arc(at(x, left), at(z, top), ISLAND * k, 0, 7);
    }
    g.fill();
  }

  // ---- the small map -------------------------------------------------------------------------
  //
  // It turns with you: up is what lies ahead, so left on it is left on the screen, and a small N says where north is.
  // Its ground is a picture of the nine zones round you, painted when you come into another one.
  //
  // It is one canvas, and it is painted in EVERY frame, also when nothing has changed. Measured on 2026-12-23: a page
  // that shows something new only now and then over the engine's picture makes frames late, 5 of 60 at 20 changes a
  // second, and one that does so in every frame makes none.

  const ground = make("canvas"), face = make("canvas"), north = make("canvas"), frame = make("canvas");
  const small = button("", "Map", () => show(true), face), pen = face.getContext("2d");
  small.id = "minimap";
  small.title = "Map (M)";
  small.hidden = true;
  small.addEventListener("mousemove", (e) => e.stopPropagation());
  const ratio = () => Math.min(2, devicePixelRatio || 1), WIDE = 'Rajdhani, Bahnschrift, "DIN Alternate", "Avenir Next Condensed", sans-serif';
  /** CSS pixels round the map for its ring and the N, and below it for the zone's name. */
  const ROOM = 10, NAME = 36;
  /** `radius` in CSS pixels, `dots`: the screen's pixels for each of them. */
  let radius = 0, dots = 1, reach = 0, middle = null, painted = -1, ticking = 0, lit = false, soil = null, people = 1;
  /** With two thumbs there is one small line under it: how many frames a second, `#fps`. A new zone's name, or how many
   *  others are here, takes its place for a moment. */
  const NEWS_MS = 3500, thumbs = () => "thumbs" in document.documentElement.dataset;
  let line = "", news = { text: "", until: 0 }, zone = null, met = 1;
  function lineNow(now, at) {
    const kind = kindAt(...at.cell);
    if (kind !== zone) [zone, news] = [kind, { text: kind ? nameOf(kind).toUpperCase() : "", until: now + NEWS_MS }];
    if (at.people !== met) {
      if (met <= 1 && at.people > 1) news = { text: `${at.people} PEOPLE HERE`, until: now + NEWS_MS };
      met = at.people;
    }
    return now < news.until ? news.text : "";
  }

  /** What lies over the ground and doesn't turn: ring, arrow and name. And the N, by itself. */
  function paintFrame() {
    const g = frame.getContext("2d"), c = (ROOM + radius) * dots, kind = middle && kindAt(...middle), narrow = radius < 70;
    [frame.width, frame.height] = [face.width, face.height];
    for (const [colour, wide, out] of [["rgba(6, 14, 22, .9)", 3, 0.5], [lit ? "#8fe3ff" : "rgba(143, 227, 255, .45)", lit ? 2 : 1, 2.5]]) {
      g.strokeStyle = colour;
      g.lineWidth = wide * dots;
      g.beginPath();
      g.arc(c, c, (radius + out) * dots, 0, 7);
      g.stroke();
    }
    arrow(g, c, c, 0, 10 * dots);
    // With two thumbs the name stands in the line below, and nothing is ever painted outside the ring: on an iPhone two corners of its dark
    // ground stayed there after it had gone.
    if (kind && !thumbs()) {
      const text = nameOf(kind).toUpperCase(), size = (narrow ? 12 : 14) * dots, high = (narrow ? 18 : 21) * dots, top = (ROOM * 1.8 + radius * 2) * dots;
      g.font = `700 ${size}px ${WIDE}`;
      if ("letterSpacing" in g) g.letterSpacing = `${(narrow ? 0.05 : 0.1) * size}px`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const wide = Math.min(frame.width, g.measureText(text).width + 14 * dots);
      g.fillStyle = "rgba(6, 14, 22, .78)";
      g.fillRect(Math.round(c - wide / 2), Math.round(top), Math.round(wide), high);
      g.fillStyle = "#e6f2f8";
      g.fillText(text, c, top + high * 0.54, frame.width - 8 * dots);
      // Why nobody else is here is `states.js`'s to say.
      if (!thumbs() && people > 1) {
        const who = `${people} people here`, low = 17 * dots, over = top - low - 3 * dots;
        g.font = `600 ${(narrow ? 11 : 12.5) * dots}px ${WIDE}`;
        if ("letterSpacing" in g) g.letterSpacing = "0px";
        const wide = Math.min(frame.width, g.measureText(who).width + 12 * dots);
        g.fillStyle = "rgba(6, 14, 22, .78)";
        g.fillRect(Math.round(c - wide / 2), Math.round(over), Math.round(wide), low);
        g.fillStyle = "#8fe3ff";
        g.fillText(who, c, over + low * 0.54, frame.width - 8 * dots);
      }
    }
    north.width = north.height = 18 * dots;
    const n = north.getContext("2d"), m = 9 * dots;
    n.fillStyle = "#06101a";
    n.beginPath();
    n.arc(m, m, m, 0, 7);
    n.fill();
    n.fillStyle = "#8fe3ff";
    n.font = `700 ${13 * dots}px ${WIDE}`;
    n.textAlign = "center";
    n.textBaseline = "middle";
    n.fillText("N", m, m * 1.08);
  }
  /** In whole pixels of the screen, so that nothing has to scale it. */
  function fit() {
    radius = small.clientWidth / 2;
    dots = Math.min(3, devicePixelRatio || 1);
    [face.width, face.height] = [(radius + ROOM) * 2, radius * 2 + ROOM + NAME].map((v) => Math.round(v * dots));
    Object.assign(face.style, { left: `${-ROOM}px`, top: `${-ROOM}px`, width: `${face.width / dots}px`, height: `${face.height / dots}px` });
    paintFrame();
  }
  const light = () => {
    const on = small.matches(":hover, :focus-visible");
    if (on !== lit) { lit = on; paintFrame(); }
  };
  for (const name of ["pointerenter", "pointerleave", "focus", "blur"]) small.addEventListener(name, light);

  function paintGround(cell) {
    const size = Math.round(TILE * 3 * ratio()), g = ground.getContext("2d");
    if (ground.width !== size) ground.width = ground.height = size;
    g.fillStyle = "#0a1520";
    g.fillRect(0, 0, size, size);
    const view = { left: (cell[0] - 1.5) * CELL, top: (cell[1] - 1.5) * CELL, k: size / 3 / CELL, w: size, h: size };
    land(g, view);
    roads(g, view, ratio());
    middle = cell;
    painted = edition;
    soil = pen.createPattern(ground, "no-repeat");
    paintFrame();
  }
  function follow(now) {
    ticking = requestAnimationFrame(follow);
    const at = world() && here();
    if (at) {
      if (thumbs()) {
        const next = lineNow(now, at);
        if (next !== line) { line = next; wordsAt = 0; }
      }
      paintSmall(at);
    }
    if (thumbs()) paintNumbers();
  }
  function paintSmall(at) {
    if (people !== at.people) { people = at.people; paintFrame(); }
    if (!middle || middle[0] !== at.cell[0] || middle[1] !== at.cell[1] || painted !== edition) paintGround(at.cell);
    const wanted = at.onFoot ? NEAR : FAR;
    reach = !reach || calm || Math.abs(wanted - reach) < 1 ? wanted : reach + (wanted - reach) * 0.1;
    const tile = ground.width / 3, c = (ROOM + radius) * dots, scale = radius * dots / reach * CELL / tile;
    pen.clearRect(0, 0, face.width, face.height);
    // The brush is moved, not the pattern: Safari takes a pattern's own transform only the first time it is painted with,
    // so on an iPhone the ground stood still under the turning N until one came into another zone (2026-12-27).
    const [x, z] = [at.x / CELL - middle[0] + 1.5, at.z / CELL - middle[1] + 1.5].map((v) => v * tile);
    pen.setTransform(new DOMMatrix().translateSelf(c, c).rotateSelf(at.heading * 180 / Math.PI).scaleSelf(scale).translateSelf(-x, -z));
    pen.fillStyle = soil;
    pen.beginPath();
    pen.arc(x, z, radius * dots / scale, 0, 7);
    pen.fill();
    pen.resetTransform();
    pen.drawImage(frame, 0, 0);
    pen.drawImage(north, c + Math.sin(at.heading) * radius * dots - north.width / 2, c - Math.cos(at.heading) * radius * dots - north.width / 2);
  }
  /** Paints the map once while nobody sees it. A browser builds its programs for lines, circles and pictures when they
   *  are first drawn, and holds the engine's picture up meanwhile: 0.2 s the first time on a computer (Chrome on a Mac,
   *  2026-12-24). That is at the press on PLAY now, and not when somebody flies already. */
  function rehearse() {
    [radius, dots] = [60, Math.min(3, devicePixelRatio || 1)];
    [face.width, face.height] = [(radius + ROOM) * 2 * dots, (radius * 2 + ROOM + NAME) * dots].map(Math.round);
    paintSmall({ x: 0, z: 0, cell: [0, 0], heading: 0.5, onFoot: false, people: 2 });
    [middle, reach] = [null, 0];
  }

  // ---- pictures a second ---------------------------------------------------------------------
  //
  // With two thumbs only: one short line under the map, always there. The engine's own table, drawn into its picture, lies behind
  // the buttons on a phone and can't be read there, so it comes only when one asks for it, with a tap on the line or in the
  // settings, and stands below the buttons. Both are painted in every frame, like the small map and for the same reason.

  const rateFace = make("canvas"), rate = button("", "Frames a second. Tap for all numbers", () => { menu.turnNumbers(); wordsAt = 0; }, rateFace);
  const table = make("canvas"), WORDS_MS = 500;
  rate.id = "fps";
  table.id = "numbers";
  rate.hidden = table.hidden = true;
  let wordsAt = 0;
  /** What is to be seen on the two, written anew twice a second. */
  const rateText = make("canvas"), tableText = make("canvas");
  function paintNumbers() {
    const now = performance.now();
    if (now - wordsAt >= WORDS_MS) {
      wordsAt = now;
      const says = window.engine2?.says?.() ?? "", [, fps, worst] = /fps +([\d.]+) +worst +([\d.]+)/.exec(says) ?? [];
      table.hidden = !menu.numbers();
      writeRate(+fps, +worst);
      if (!table.hidden) writeTable(says.split("\n"));
    }
    for (const [face, text] of [[rateFace, rateText], [table, tableText]]) {
      if (face.width !== text.width || face.height !== text.height) [face.width, face.height] = [text.width, text.height];
      const g = face.getContext("2d");
      g.clearRect(0, 0, face.width, face.height);
      if (text.width && text.height) g.drawImage(text, 0, 0);
    }
  }
  /** Empties a canvas that is so many CSS pixels large. */
  function clean(canvas, wide, high) {
    [canvas.width, canvas.height] = [wide, high].map((v) => Math.round(v * dots));
    const g = canvas.getContext("2d");
    g.scale(dots, dots);
    g.textBaseline = "middle";
    return g;
  }
  /** After a return to the page the engine's last five seconds have a gap in them, and that is no slow frame. */
  const WORST_MS = 5500, WELL = "#8fe3ff", SLOW = "#ffd27a", BAD = "#ff7a6b";
  let returned = -WORST_MS;
  document.addEventListener("visibilitychange", () => { if (!document.hidden) returned = performance.now(); });
  /** "62 FPS · 24 ms": how fast it draws, and how long the server's answer takes, which only `window.states` knows. */
  function writeRate(fps, worst) {
    const wide = rate.clientWidth, g = clean(rateText, wide, rate.clientHeight), HIGH = 18;
    if (line) {
      g.font = `700 13px ${WIDE}`;
      const long = Math.min(wide - 14, g.measureText(line).width), left = Math.min(wide - (small.clientWidth || wide) / 2 - long / 2, wide - long - 7);
      g.fillStyle = "rgba(6, 14, 22, .78)";
      g.fillRect(left - 7, 0, long + 14, HIGH);
      g.fillStyle = "#e6f2f8";
      g.fillText(line, left, HIGH * 0.54, long);
      return void (rate.dataset.says = line);
    }
    if (!(fps > 0)) return;
    const net = window.states?.numbers?.(), late = net ? ` · ${net.latency == null ? "--" : `${Math.round(net.latency)} ms`}` : "", drawn = `${Math.round(fps)} FPS`;
    const gap = performance.now() - returned > WORST_MS && worst > 100, fonts = [`700 13px ${WIDE}`, `500 13px ${WIDE}`];
    const [a, b] = [drawn, late].map((text, i) => { g.font = fonts[i]; return g.measureText(text).width; });
    const long = a + b, left = Math.min(wide - (small.clientWidth || wide) / 2 - long / 2, wide - long - 7);   // in the middle under the map, if it fits
    g.fillStyle = "rgba(6, 14, 22, .78)";
    g.fillRect(left - 7, 0, long + 14, HIGH);
    g.fillStyle = "#c4dce8";
    g.fillText(late, left + a, HIGH * 0.54);
    g.font = fonts[0];
    g.fillStyle = fps < 30 || gap ? BAD : fps < 50 ? SLOW : WELL;
    g.fillText(drawn, left, HIGH * 0.54);
    rate.dataset.says = drawn + late;                        // for tests: a picture has no words
  }
  function writeTable(lines) {
    const wide = table.clientWidth, EDGE = 8, MOST = 11, face = (px) => `${px}px ui-monospace, Menlo, monospace`;
    let g = clean(tableText, wide, 1);
    g.font = face(MOST);
    const room = parseFloat(getComputedStyle(table).maxHeight) || Infinity;
    const size = Math.min(MOST, MOST * (wide - 2 * EDGE) / Math.max(1, ...lines.map((l) => g.measureText(l).width)), (room - 2 * EDGE) / lines.length / 1.4), high = size * 1.4;
    g = clean(tableText, wide, lines.length * high + 2 * EDGE);
    table.style.height = `${tableText.height / dots}px`;
    g.fillStyle = "rgba(6, 14, 22, .78)";
    g.fillRect(0, 0, wide, tableText.height);
    g.font = face(size);
    g.fillStyle = "#e6f2f8";
    lines.forEach((line, i) => g.fillText(line, EDGE, EDGE + (i + 0.5) * high));
  }

  /** Only while somebody flies. */
  function look() {
    const flying = ["flying", "touring"].includes(menu.mode()), on = flying && !!world();
    if (on === !small.hidden && flying === !!ticking) return;
    small.hidden = !on;
    rate.hidden = !flying;
    table.hidden = true;
    cancelAnimationFrame(ticking);
    ticking = wordsAt = 0;
    if (!flying) return;
    fit();
    ticking = requestAnimationFrame(follow);
  }

  // ---- the big map ---------------------------------------------------------------------------

  const canvas = make("canvas"), what = make("small"), title = make("b"), facts = make("span"), card = make("section", "card", what, title, facts);
  const go = button("go", "", travel, "Go here");
  card.append(go);
  card.setAttribute("aria-live", "polite");
  const tools = make("div", "tools", button("", "Zoom in", () => zoom(2), "+"), button("", "Zoom out", () => zoom(0.5), "−"), button("me", "Show where I am", toMe, make("i")));
  const close = button("close", "Close the map", () => show(false), "Close");
  const root = make("div", "", canvas, make("header", "", make("b", "", "Map"), close), tools, card);
  root.id = "map";
  root.hidden = true;
  root.tabIndex = -1;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Map");

  /** The middle of the picture in the world's metres, and CSS pixels for a metre. */
  let view = null;
  /** Where it is going, the place that was chosen, and the one under the mouse. */
  let aim = null, chosen = null, under = null, dirty = false, drawing = 0, drawn = null, width = 0, height = 0;
  /** The whole world with a pixel for each zone, for when they are small. */
  let whole = null;

  const first = () => Math.max(width / ACROSS, SMALLEST) / CELL;
  const least = () => Math.min(width, height) / (world().side * CELL) * 0.94;
  function hold(v) {
    const k = clamp(v.k, least(), NEAREST), side = world().side * CELL / 2;
    // The world never leaves the picture, and stands in the middle where all of it fits.
    const room = (long) => Math.max(0, side - long / 2 / k + Math.min(120 / k, side));
    return { k, x: clamp(v.x, -room(width), room(width)), z: clamp(v.z, -room(height), room(height)) };
  }
  const put = (v) => { view = hold(v); aim = null; dirty = true; };
  function glide(v) {
    if (calm) return put(v);
    aim = { from: view, to: hold(v), since: performance.now() };
    dirty = true;
  }
  /** Zooms by a factor and leaves the place under (x, y) where it is. */
  function zoom(by, x = width / 2, y = height / 2, soft = true) {
    const from = aim && soft ? aim.to : view, k = clamp(from.k * by, least(), NEAREST);
    const to = { k, x: from.x + (x - width / 2) * (1 / from.k - 1 / k), z: from.z + (y - height / 2) * (1 / from.k - 1 / k) };
    (soft ? glide : put)(to);
  }
  function toMe() {
    const me = here();
    if (me) glide({ x: me.x, z: me.z, k: Math.max(view.k, first()) });
  }
  const spotAt = (x, y) => ({ x: view.x + (x - width / 2) / view.k, z: view.z + (y - height / 2) / view.k });
  /** What a click there means: a spot, or from high up the zone. */
  function placeAt(x, y) {
    const at = spotAt(x, y), cell = [Math.round(at.x / CELL), Math.round(at.z / CELL)], kind = kindAt(...cell);
    if (!kind) return null;
    const exact = view.k * CELL >= EXACT;
    return { cell, kind, exact, x: exact ? at.x : cell[0] * CELL, z: exact ? at.z : cell[1] * CELL };
  }

  function paintWhole() {
    const { side, half } = world(), g = (whole = make("canvas")).getContext("2d");
    whole.width = whole.height = side;
    for (let z = -half; z <= half; z++) for (let x = -half; x <= half; x++) {
      const kind = kindAt(x, z);
      if (!kind) continue;
      g.fillStyle = factsOf(kind).colour;
      g.fillRect(x + half, z + half, 1, 1);
    }
  }
  function arrow(g, x, y, heading, size) {
    g.save();
    g.translate(x, y);
    g.rotate(-heading);
    g.beginPath();
    g.moveTo(0, -size);
    g.lineTo(size * 0.72, size * 0.8);
    g.lineTo(0, size * 0.42);
    g.lineTo(-size * 0.72, size * 0.8);
    g.closePath();
    g.lineJoin = "round";
    g.lineWidth = size * 0.42;
    g.strokeStyle = "#05121c";
    g.stroke();
    g.fillStyle = "#8fe3ff";
    g.fill();
    g.restore();
  }
  function paint(me) {
    const r = ratio(), g = canvas.getContext("2d"), w = canvas.width, h = canvas.height, k = view.k * r, v = { left: view.x - w / 2 / k, top: view.z - h / 2 / k, k, w, h };
    const px = (x) => (x - v.left) * k, py = (z) => (z - v.top) * k, cell = CELL * view.k;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#08121c";
    g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = "high";
    if (cell <= MELTED) {
      if (!whole) paintWhole();
      const side = world().side * HALF;
      g.imageSmoothingEnabled = false;
      g.drawImage(whole, px(-side), py(-side), side * 2 * k, side * 2 * k);
      g.imageSmoothingEnabled = true;
    } else land(g, v, clamp((cell - MELTED) / (MELTS - MELTED), 0, 1));
    roads(g, v, r);
    if (cell >= NAMED) {
      const [x0, z0, x1, z1] = cellsIn(v), size = clamp(cell / 9, 12, 22) * r;
      g.font = `700 ${size}px ${WIDE}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.lineWidth = size * 0.34;
      g.strokeStyle = "rgba(4, 10, 16, .78)";
      g.fillStyle = "#f2fbff";
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const kind = kindAt(x, z);
        if (!kind) continue;
        const text = nameOf(kind).toUpperCase(), at = [px(x * CELL), py(z * CELL - HALF * 0.62)];
        g.strokeText(text, ...at);
        g.fillText(text, ...at);
      }
    }
    if (chosen) {
      const x = px(chosen.x), y = py(chosen.z), half = Math.max(HALF * k, 5 * r);
      g.lineWidth = 2 * r;
      for (const [colour, more] of [["#05121c", 2 * r], ["#ffcd73", 0]]) {
        g.strokeStyle = colour;
        g.lineWidth = 2 * r + more;
        g.beginPath();
        if (chosen.exact) g.arc(x, y, 9 * r, 0, 7);
        else g.rect(x - half, y - half, half * 2, half * 2);
        g.stroke();
      }
      if (chosen.exact) {
        g.fillStyle = "#ffcd73";
        g.beginPath();
        g.arc(x, y, 3 * r, 0, 7);
        g.fill();
      }
    }
    if (me) arrow(g, px(me.x), py(me.z), me.heading, 12 * r);
  }
  function tick(now) {
    drawing = requestAnimationFrame(tick);
    if (aim) {
      const t = clamp((now - aim.since) / 260, 0, 1), s = 1 - (1 - t) ** 3, { from, to } = aim, k = from.k * (to.k / from.k) ** s;
      // The middle goes as the zoom does, so that the place under the mouse stays there.
      const share = Math.abs(to.k - from.k) < 1e-6 ? s : (1 / from.k - 1 / k) / (1 / from.k - 1 / to.k);
      view = { k, x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share };
      if (t === 1) aim = null;
      dirty = true;
    }
    const me = here(), seen = me && `${me.x.toFixed(1)} ${me.z.toFixed(1)} ${me.heading.toFixed(2)} ${edition}`;
    if (!dirty && seen === drawn) return;
    dirty = false;
    drawn = seen;
    paint(me);
    tell(me);
  }

  const WINDS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  /** The chosen place, or the one under the mouse, or where you are. */
  function tell(me) {
    const place = chosen ?? under ?? (me && { cell: me.cell, kind: kindAt(...me.cell), x: me.x, z: me.z, me: true });
    card.hidden = !place;
    go.hidden = !chosen;
    if (!place) return;
    set(what, chosen ? "Chosen" : place.me ? "You are here" : "Under the pointer");
    set(title, place.kind ? nameOf(place.kind) : "Nothing");
    const at = place.cell.join(" ");
    if (place.me || !me) return set(facts, touch && place.me ? `${at} · tap a place to go there` : place.me ? `${at} · click a place to go there` : at);
    const dx = place.x - me.x, dz = place.z - me.z, far = Math.hypot(dx, dz), wind = WINDS[Math.round(Math.atan2(dx, -dz) / (Math.PI / 4) + 8) % 8];
    set(facts, `${at} · ${far < 1000 ? `${Math.round(far / 10) * 10} m` : `${(far / 1000).toFixed(1)} km`} ${wind} of you`);
  }

  // ---- going there ---------------------------------------------------------------------------

  /** From a cell's own axes to its zone's, which may be turned. Backwards with a negative turn. */
  const turned = (turn, x, z) => { const c = Math.cos(turn * Math.PI / 2), s = Math.sin(turn * Math.PI / 2); return [x * c - z * s, x * s + z * c]; };
  const squareOf = (v) => clamp(Math.floor((v / CELL + 0.5) * TOPS), 0, TOPS - 1);
  /** How high things stand round a place in a zone: the highest there and in the squares beside it, or null. */
  function topAt(kind, turn, x, z) {
    const { low, step, tops } = factsOf(kind), [zx, zz] = turned(turn, x, z).map(squareOf);
    let top = null;
    for (let i = zz - 1; i <= zz + 1; i++) for (let j = zx - 1; j <= zx + 1; j++) {
      const n = i < 0 || j < 0 || i >= TOPS || j >= TOPS ? -1 : DIGITS.indexOf(tops[i * TOPS + j]);
      if (n >= 0) top = Math.max(top ?? -Infinity, low + n * step);
    }
    return top;
  }
  /** Where one can stand there: low, level and with nothing over it, in the same square of 18 m or in the nearest that has
   *  such a place, up to 70 m away: in a wood that is a clearing or the road. Or null. */
  function standAt(kind, turn, x, z) {
    const { low, step, stands } = factsOf(kind), [j, i] = turned(turn, x, z).map(squareOf);
    let best = null;
    for (let r = Math.max(0, i - 4); r <= Math.min(TOPS - 1, i + 4); r++) for (let c = Math.max(0, j - 4); c <= Math.min(TOPS - 1, j + 4); c++) {
      const [y, k] = [0, 1].map((n) => DIGITS.indexOf(stands[(r * TOPS + c) * 2 + n])), far = Math.hypot(r - i, c - j);
      if (y >= 0 && k >= 0 && far < (best?.far ?? 4.1)) best = { far, r, c, y, k };
    }
    if (!best) return null;
    const spot = (square, part) => ((square + (part + 0.75) / 8) / TOPS - 0.5) * CELL, [px, pz] = turned(-turn, spot(best.c, best.k % 8), spot(best.r, best.k >> 3));
    return [px, low + best.y * step + STEP_DOWN, pz];
  }
  function poseFor({ cell, kind, exact, x, z }, me, onFoot) {
    const spot = window.menuWorld.spots?.[kind];
    if (!exact && spot && !turnAt(...cell)) return [0, ...cell, ...spot];
    const [px, pz] = [x - cell[0] * CELL, z - cell[1] * CELL].map((v) => clamp(v, -HALF + 1, HALF - 1)), turn = turnAt(...cell);
    const own = onFoot ? standAt(kind, turn, px, pz) : null;
    if (own) return [0, ...cell, ...own, me?.heading ?? 0, 0];
    // A zone nobody has looked at from above may be as high as any.
    return [0, ...cell, px, (factsOf(kind).tops ? topAt(kind, turn, px, pz) ?? 20 : 280) + OVER, pz, me?.heading ?? 0, -0.3];
  }
  const press = (code) => { for (const type of ["keydown", "keyup"]) document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true })); };
  /** By way of the menu: behind the zone's still picture until it is all there. Then you go on as you were. */
  async function travel() {
    if (!chosen || menu.mode() !== "map") return;
    const { way, rides } = window.engine2.progress(), place = chosen, pose = poseFor(place, here(), way === 2);
    shut();
    await menu.goTo(place.kind, pose);
    // A camera that is put somewhere flies through everything.
    if (menu.mode() === "flying" && window.engine2.progress().way === 0 && way > 0) press(rides ? "KeyB" : way === 2 ? "KeyF" : "KeyN");
  }

  // ---- open and closed -----------------------------------------------------------------------

  function measure() {
    const { clientWidth, clientHeight } = root, r = ratio();
    if (!clientWidth || !clientHeight) return;
    [width, height] = [clientWidth, clientHeight];
    [canvas.width, canvas.height] = [Math.round(width * r), Math.round(height * r)];
    if (view) put(view);
  }
  function shut() {
    root.hidden = true;
    cancelAnimationFrame(drawing);
    fingers.clear();
    // Megabytes that a phone can use better.
    canvas.width = canvas.height = 1;
  }
  function show(on) {
    if (on === !root.hidden || (on && !world()) || !menu.map(on)) return;
    if (!on) return shut();
    void fetchPictures();
    root.hidden = false;
    [chosen, under, drawn, aim] = [null, null, null, null];
    measure();
    // With you in the middle, and later as near as it was left.
    const me = here();
    put({ x: me?.x ?? view?.x ?? 0, z: me?.z ?? view?.z ?? 0, k: view?.k ?? first() });
    root.focus({ preventScroll: true });
    drawing = requestAnimationFrame(tick);
  }

  /** The menu has its hand on the keys first and leaves them to this one while the map is open. */
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("#panels")) return;
    if (root.hidden) {
      if (e.code !== "KeyM" || e.repeat || menu.mode() !== "flying" || !world()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      return show(true);
    }
    e.stopImmediatePropagation();                            // the camera hears none of it
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code], onButton = document.activeElement?.tagName === "BUTTON";
    if (e.code === "Escape" || (e.code === "KeyM" && !e.repeat)) show(false);
    else if (by) glide({ ...(aim?.to ?? view), x: (aim?.to ?? view).x + by[0] * 120 / view.k, z: (aim?.to ?? view).z + by[1] * 120 / view.k });
    else if (["Equal", "NumpadAdd"].includes(e.code)) zoom(1.5);
    else if (["Minus", "NumpadSubtract"].includes(e.code)) zoom(1 / 1.5);
    else if (e.code === "Enter" && !onButton && !e.repeat) {
      if (chosen) void travel();
      else choose(placeAt(width / 2, height / 2));           // without a mouse: the middle
    } else return;
    e.preventDefault();
  }, { capture: true });

  function choose(place) {
    chosen = place;
    dirty = true;
  }

  // ---- mouse, touchpad and fingers -------------------------------------------------------------

  const fingers = new Map();
  let moved = 0, pinched = false, tapped = { at: 0, x: 0, y: 0 };
  const middleOf = () => {
    const [a, b = a] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    e.preventDefault();
    root.focus({ preventScroll: true });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* it ended already */ }
    if (!fingers.size) [moved, pinched] = [0, false];
    if (fingers.size < 2) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) pinched = true;
    if (aim) put(view);
  });
  canvas.addEventListener("pointermove", (e) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) {
      if (e.pointerType === "touch") return;
      under = placeAt(e.clientX, e.clientY);
      drawn = null;                                          // only the words change, but the picture is cheap
      return;
    }
    const was = middleOf();
    [finger.x, finger.y] = [e.clientX, e.clientY];
    const now = middleOf();
    moved += Math.hypot(now.x - was.x, now.y - was.y);
    if (moved < 5 && !pinched) return;
    under = null;
    canvas.classList.add("held");
    put({ ...view, x: view.x - (now.x - was.x) / view.k, z: view.z - (now.y - was.y) / view.k });
    if (fingers.size === 2 && was.wide > 0 && now.wide > 0) zoom(now.wide / was.wide, now.x, now.y, false);
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    canvas.classList.remove("held");
    if (e.type !== "pointerup" || moved >= 5 || pinched) return;
    // Twice in one place: nearer.
    const again = performance.now() - tapped.at < 350 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 24;
    tapped = { at: again ? 0 : performance.now(), x: e.clientX, y: e.clientY };
    if (again) zoom(2.5, e.clientX, e.clientY);
    else choose(placeAt(e.clientX, e.clientY));
  };
  for (const name of ["pointerup", "pointercancel"]) canvas.addEventListener(name, lift);
  canvas.addEventListener("pointerleave", () => { under = null; dirty = true; });
  root.addEventListener("wheel", (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Two fingers closing on a touchpad come as a wheel with Ctrl, in small steps.
    const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    zoom(Math.exp(-clamp(pixels, -240, 240) * (e.ctrlKey ? 0.012 : 0.0022)), e.clientX, e.clientY, false);
  }, { passive: false });
  // Safari tells of a touchpad's two fingers in its own way. On a phone the fingers above have done it.
  let grown = 1;
  root.addEventListener("gesturestart", (e) => { e.preventDefault(); grown = 1; });
  root.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    if (!fingers.size) zoom(e.scale / grown, e.clientX, e.clientY, false);
    grown = e.scale;
  });
  // The engine turns the camera when the mouse is dragged anywhere on the page.
  root.addEventListener("mousemove", (e) => e.stopPropagation());
  root.addEventListener("contextmenu", (e) => e.preventDefault());

  // ---- the start -----------------------------------------------------------------------------

  const looks = fileAt("map.css");
  if (!looks) return;
  void window.addFile(() => Object.assign(make("link"), { rel: "stylesheet", href: looks })).then((came) => {
    if (!came) return;
    // After an error the menu is gone for good and the page lives on. The first click there fetches this script.
    const menuBox = document.getElementById("menu");
    if (!menuBox) return;
    document.body.append(small, table, rate, root);
    addEventListener("resize", () => {
      if (!root.hidden) measure();
      if (!small.hidden) fit();
    });
    // A finger, or the mouse again: the size and the line below are others.
    new MutationObserver(() => { if (!small.hidden) fit(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-thumbs"] });
    new MutationObserver(look).observe(menuBox, { attributes: true, attributeFilter: ["data-mode"] });
    // The list of zones may come later than this script.
    void (async () => {
      for (const since = performance.now(); !world() && performance.now() - since < NEVER_COMES;) await sleep(500);
      if (!world()) return;
      look();
      if (small.hidden) rehearse();
      void whenQuiet();
    })();
  });
})();
