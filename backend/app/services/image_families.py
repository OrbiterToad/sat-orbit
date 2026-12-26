"""Photos of a satellite's model, for the many satellites nobody has photographed one by one.

Each family lists hand-picked files on Wikimedia Commons that show the same kind of craft: the
same series (Starlink, GPS IIF), the same platform (Eurostar 3000) or, for spent rocket stages,
the rocket they came from. Families are matched by catalogue name first, then by the platform
("bus") from GCAT. The first match wins, so narrower families go above wider ones.
"""

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Family:
    label: str
    files: tuple[str, ...]
    name: str | None = None
    bus: str | None = None
    kind: str = "model"  # "model", "platform", "rocket" or "station"

    def note(self) -> str:
        if self.kind == "platform":
            return f"Other satellites built on the same platform, {self.label}. Antennas and instruments differ."
        if self.kind == "rocket":
            return f"This object is a spent stage of a {self.label} rocket. The pictures show the rocket or its stage."
        if self.kind == "station":
            return f"Pictures of the whole {self.label}, which this module is part of."
        return f"Pictures of the {self.label} design, not of this particular one."


FAMILIES: tuple[Family, ...] = (
    # Large constellations
    Family("Starlink", (
        "Starlink v1.5 satellite California Science Center.jpg", "Starlink 01.webp", "Starlink 02.webp",
        "Starlink Mission (47926144123).jpg"), name=r"^STARLINK\b"),
    Family("OneWeb", (
        "OneWeb satellite manufacturing facility, Merritt Island, Florida, 2019 01.jpg",
        "OneWeb satellite manufacturing facility, Merritt Island, Florida, 2019 02.jpg"), name=r"^ONEWEB\b"),
    Family("BlueWalker 3 and BlueBird", (
        "BlueWalker 3 imaged from the ground (ann23034b).jpg",), name=r"^(SPACEMOBILE|BLUEBIRD|BLUEWALKER)\b"),
    Family("CYGNSS", (
        "CYGNSS spacecraft model.png", "CYGNSS observatoriesStacked.jpg",
        "CYGNSS spacecraft in Vandenberg Building 1555 (VAFB-20161002-PH RNB01 0048).jpg"), name=r"^(CYGFM|CYGNSS)"),

    # Navigation
    Family("GPS III", ("GPS Block IIIA.jpg",), name=r"^GPS BIII"),
    Family("GPS IIF", ("Navstar-2F.jpg", "GPS Satellite NASA art-iif.jpg"), name=r"^GPS BIIF"),
    Family("GPS IIR-M", ("GPS-IIRM.jpg",), name=r"^GPS BIIRM"),
    Family("GPS IIR", ("GPS-IIR.jpg",), name=r"^GPS BIIR"),
    Family("GLONASS-K2", ("Глонасс-К2.jpg",), name=r"^COSMOS (2569|2584)\b"),
    Family("GLONASS-K", (
        "Glonass K Navigation Spacecraft model at Cebit 2011 Satellite, general view from the right (modified).jpg",),
        name=r"^COSMOS \d+ \(70\dK\)"),
    Family("GLONASS-M", (
        "Glonass-M spacecraft - ParkPatriot2015part13-490.jpg", "CeBIT 2011 Samstag PD 110.JPG",
        "Glonass-M - MAKS2015part8-13.jpg"), bus=r"^Uragan"),
    Family("Galileo", (
        "Galileo satellite model.jpg", "Galileo vacuum test ESA383192.jpg",
        "Galileo in flight configuration for acoustic testing ESA295946.jpg"), name=r"\(GALILEO\b"),
    Family("BeiDou", (
        "Beidou-3 Satellite Mockup.jpg", "Beidou satellite mockup at FING UNLP 01.jpg",
        "Chinese news rendering of Beidou satellite.png"), name=r"^BEIDOU\b"),
    Family("IRNSS / NavIC", ("IRNSS Series 1.jpg",), name=r"^(IRNSS|NVS)-"),

    # Crewed spacecraft and stations
    Family("Tiangong space station", (
        "Chinese Tiangong Space Station.jpg", "Rear view of Tiangong Space Station.jpg", "Chinese Space Station.png"),
        name=r"^CSS\b", kind="station"),
    Family("Tianzhou", ("Tianzhou Rendering.png",), name=r"^TIANZHOU\b"),
    Family("Shenzhou", (
        "Shenzhou 7 spacecraft model 1.jpg", "Maquette d'un vaisseau Shenzhou.jpg"), name=r"^(SHENZHOU|SZ-)"),
    Family("Progress", ("ISS Progress cargo spacecraft.jpg", "Progress MS-07.jpg"), name=r"^PROGRESS\b"),
    Family("Soyuz", ("Soyuz TMA-7 spacecraft2edit1 (cropped).jpg",), name=r"^SOYUZ\b"),
    Family("Crew Dragon", ("Crew Dragon at the ISS for Demo Mission 1 (cropped).jpg",), name=r"^(CREW )?DRAGON\b"),
    Family("Cygnus", ("ISS-45 Cygnus 5 approaching the ISS - crop.jpg",), name=r"^CYGNUS\b"),

    # Military and relay
    Family("TDRS", ("TDRS-M prior to encapsulation at Astrotech Titusville (KSC-20170713-PH GEB01 0033).jpg",
                    "TDRS-K satellite before launch.jpg"), name=r"^TDRS\b"),
    Family("AEHF", ("AEHF 1.jpg",), name=r"^AEHF\b"),
    Family("MUOS", ("MUOS new.jpg", "MUOS.jpg"), name=r"^MUOS\b"),
    Family("Wideband Global SATCOM", ("Wideband Global SATCOM.jpg",), name=r"^WGS\b"),
    Family("SBIRS GEO", ("SBIRS-GEO.jpg",), name=r"^SBIRS\b"),
    Family("UHF Follow-On", ("UFO satellite.jpg",), name=r"^UFO \d"),
    Family("Skynet 5", ("Skynet-5 satellite.jpg",), name=r"^SKYNET 5"),
    Family("DMSP Block 5D", ("DMSP Block5.jpg",), name=r"^DMSP\b"),
    Family("Molniya", ("Molniya-1 satellite.jpg", "Molniya.jpg"), name=r"^MOLNIYA\b"),
    Family("Luch", ("CeBIT 2011 Samstag PD 108.JPG",), name=r"^LUCH 5[ABV]\b"),

    # Weather and Earth observation
    Family("GOES-R", ("GOES-R Spacecraft Art on Side Front Left (14213075849).png",), name=r"^GOES 1[6-9]\b"),
    Family("Fengyun-2", ("20090829 Model of Fengyun-2 4002.JPG",), name=r"^FENGYUN 2"),
    Family("Fengyun-3", ("Fengyun 3 satellite mockup.jpg",), name=r"^FENGYUN 3"),
    Family("Fengyun-4", ("Fengyun 4 mockup at NMC.jpg",), name=r"^FENGYUN 4"),
    Family("Meteor-M", ("Meteor-M 2.jpeg",), name=r"^METEOR-M"),
    Family("Elektro-L", ("Model of Electro-L Meteo-cropped.jpg", "Electro-L Cebit 2011.jpg"), name=r"^ELEKTRO-L\b"),
    Family("Meteosat Second Generation", ("MSG-4 satellite being prepared for launch.jpg",), name=r"\(MSG-\d\)"),
    Family("MetOp", ("MetOp-A & -B spacecraft model.png", "EUMETSAT – Model of Metop.jpg"), name=r"^METOP-[ABC]\b"),
    Family("Resurs-P", ("MAKS Airshow 2013 (Ramenskoye Airport, Russia) (525-06).jpg",), name=r"^RESURS-P\b"),
    Family("Gaofen", ("Chinese News Rendering of Gaofen Satellite.png",), name=r"^GAOFEN\b"),
    Family("Pléiades", ("Pléiades (satellite).jpg",), name=r"^PLEIADES \d"),
    Family("Arktika-M", ("Арктика-М.jpg",), name=r"^ARKTIKA-M\b"),
    Family("ICEYE", ("ICEYE SAR satellite Netherlands (cropped).png",), name=r"^ICEYE\b"),
    Family("BRITE", ("Polish satellite BRITE Heweliusz model in Gdansk 19.8.2014.jpg",), name=r"^BRITE\b"),
    Family("Cartosat-3", ("Render of Cartosat-3 satellite in deployed configuration.png",), name=r"^CARTOSAT-3\b"),

    # Telecom platforms, by bus
    Family("Inmarsat GX5", ("Satellite Inmarsat GX5.jpg",), name=r"^INMARSAT GX5\b"),
    Family("Inmarsat-3", ("Inmarsat-3 crop.jpg",), name=r"^INMARSAT 3-"),
    Family("Spacebus Neo", ("Satellite Konnect.jpg", "Caspk PSTSBN 100 SBNEO og.jpg"), bus=r"^Spacebus NEO", kind="platform"),
    Family("Spacebus 4000", ("Eutelsat w3b.JPG", "Apstar 6.JPG", "Nilesat.png"), bus=r"^Spacebus 4000", kind="platform"),
    Family("Eurostar 3000", (
        "EUTELSAT-172B-SATELLITE.jpg", "Eurostar 3000 satellite 1.jpg", "Eurostar 3000 satellite 2.jpg",
        "SES-14 with GOLD hosted payload.jpg"), bus=r"^Eurostar 3000", kind="platform"),
    Family("SSL 1300", ("Communications satellite with TEMPO spacecraft model.png",),
           bus=r"^((SSL|LS|FS)-1300|L-1300)", kind="platform"),
    Family("Boeing 702", ("Viasat-2-satellite.jpg", "Satélite Morelos III.jpg", "Wideband Global SATCOM.jpg"),
           bus=r"^BSS-702HP", kind="platform"),
    Family("Boeing 702SP", ("ABS-EUTELSAT Separation (16788442562).jpg",), bus=r"^BSS-702SP", kind="platform"),
    Family("Boeing 601HP", ("Asiasat-3.gif",), bus=r"^(HS|BSS)-601HP", kind="platform"),
    Family("SmallGEO", ("Small GEO (14235311762) (cropped).jpg",), bus=r"^(SmallGEO|Luxor)", kind="platform"),
    Family("DFH-4", ("Belintersat-1.jpg",), bus=r"^DFH-4(?!E)", kind="platform"),
    Family("DS2000", ("QZS-3 PressConf 01.jpg",), bus=r"^DS-2000", kind="platform"),
    Family("Ekspress-2000", ("Express-AM5 Satellite with stars.jpg", "Express-AM5 Satellite.jpg"),
           bus=r"^Ekspress-2000", kind="platform"),
    Family("Ekspress-1000", ("Экспресс АМ8.jpg",), bus=r"^Ekspress-1000(H|N)", kind="platform"),
    Family("I-2K", ("GSAT-7A in delpoyed configuration.png", "GSAT-9 Deployed.png"), bus=r"^I2K", kind="platform"),
    Family("I-3K", ("GSAT-17 Deployed.png", "GSAT-29 going through pre-launch preparations 02.jpg"), bus=r"^I3K", kind="platform"),
    Family("Astranis MicroGEO", ("Astranis microGEO Satellite.jpg", "Astranis Alaska Satellite in Space.jpg"), bus=r"^MicroGEO"),

    # Spent rocket stages
    Family("Zenit-2", ("Zenit-2 rocket ready for launch.jpg", "Zenit-2 rocket erected.jpg"), name=r"^SL-16 R/B", kind="rocket"),
    Family("Tsyklon-3", ("Циклон-3 і 8К99 (cropped).JPG",), name=r"^SL-14 R/B", kind="rocket"),
    Family("Kosmos-3M", ("Cosmos3M.jpg", "SibSAU Rocket Cosmos-3M.jpg"), name=r"^SL-8 R/B", kind="rocket"),
    Family("Vostok", ("Block-E rocket stage.png", "Vostok-2 demonstration on Red Square.jpg"), name=r"^SL-3 R/B", kind="rocket"),
    Family("Proton-K", ("Proton-K-Zarya.jpg",), name=r"^SL-12 R/B", kind="rocket"),
    Family("Soyuz", ("Soyuz TMA-3 launch.jpg",), name=r"^SL-4 R/B", kind="rocket"),
    Family("Molniya", ("Molniya-8K78M.svg",), name=r"^SL-6 R/B", kind="rocket"),
    Family("Fregat", ("Fregat rocket stage at MAKS-2015.jpg",), name=r"^FREGAT\b.*R/B"),
    Family("Long March 4B", ("CZ-4B rendering.jpg", "Maquette-Longue-Marche-4B-DSC 0002.jpg"), name=r"^CZ-4B R/B", kind="rocket"),
    Family("Long March 2C", ("CZ-2C rendering.jpg", "CZ-2C launch vehicle model.JPG"), name=r"^CZ-2C R/B", kind="rocket"),
    Family("Long March 6A", ("CZ-6A rendering.png",), name=r"^CZ-6A R/B", kind="rocket"),
    Family("Long March 8A", ("CZ-8A rendering.jpg",), name=r"^CZ-8A R/B", kind="rocket"),
    Family("Long March 12", ("CZ-12 rendering no background.png",), name=r"^CZ-12 R/B", kind="rocket"),
    Family("Ariane 4", ("Ariane42P rocket.png",), name=r"\bARIANE 4\d\S* R/B", kind="rocket"),
    Family("Ariane 5", ("Ariane 5ES with ATV 4 on its way to ELA-3.jpg",), name=r"^ARIANE 5 R/B", kind="rocket"),
    Family("H-IIA", ("H-IIA F12 launching IGS-R2.jpg",), name=r"^H-2A R/B", kind="rocket"),
    Family("Delta II", ("Delta II Dawn liftoff 1.jpg",), name=r"^DELTA 2 R/B", kind="rocket"),
    Family("Titan IVB", ("Titan IVB launching DSP-22 satellite.jpg",), name=r"^TITAN 4B R/B", kind="rocket"),
    Family("Atlas-Centaur", ("Centaur rocket stage.jpg", "Surveyor 1 launch.jpg"), name=r"^ATLAS CENTAUR\b", kind="rocket"),
    Family("Electron", ("RocketLab Electron California Science Center.jpg",
                        "TROPICS Rocket Launch (KSC-20230507-PH-RLS01 0001-reupload) (cropped).jpg"),
           name=r"^ELECTRON\b.*R/B", kind="rocket"),
)


def family_for(name: str, bus: str | None = None) -> Family | None:
    """The photo family of a catalogue satellite, or None. `bus` is GCAT's platform name."""
    name = name.strip()
    platform = (bus or "").rstrip("?")
    for family in FAMILIES:
        if family.name and re.search(family.name, name, re.I):
            return family
    # "R/B" is a rocket stage: its platform names the stage, never a satellite design.
    if not platform or "R/B" in name:
        return None
    return next((family for family in FAMILIES if family.bus and re.search(family.bus, platform, re.I)), None)
