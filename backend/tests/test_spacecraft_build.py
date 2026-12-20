from app.services.spacecraft_build import parse_gcat

HEADER = "#JCAT\tSatcat\tName\tBus\tManufacturer\tLength\tDiameter\tSpan\tShape\n# Updated 2026 Dec 19\n"


def test_parse_gcat_keeps_wanted_rows_and_blanks_dashes():
    text = HEADER + "S19548\t19548\tTDRS 3\tTDRS\tTRW\t  2.9 \t  2.4 \t 17.4 \tHex Cyl + 2 Pan\n" \
                    "S00001\t00001\tStage\t-\t-\t 28.0 \t 2.6 \t - \tCyl\n"
    rows = parse_gcat(text, {19548})
    assert set(rows) == {"19548"}
    assert rows["19548"]["bus"] == "TDRS"
    assert rows["19548"]["span_m"] == 17.4
    blank = parse_gcat(text, {1})["1"]
    assert blank["bus"] is None and blank["span_m"] is None and blank["length_m"] == 28.0
