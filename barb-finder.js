javascript:
//barbarian finder by Sophie "Shinko to Kuma"

if (window.location.href.indexOf('map') < 0) {
    window.location.assign(game_data.link_base_pure + "map");
}
else {
    var currentVillX = game_data.village.x;
    var currentVillY = game_data.village.y;
    var barbarianVillages = [];
    var innerCircle;
    var outerCircle;
    var inRangeBarb = [];
    var barbCoordArray =[];
    var backgroundColor = "#36393f";
    var borderColor = "#3e4147";
    var headerColor = "#202225";
    var titleColor = "#ffffdf";
    var laPagesLinks = [];
    var coordinates = [];
    var excludedKey = "barbFinderLossCoords:" + game_data.world + ":" + game_data.player.id;
    var initialExcluded = "459|553 454|546 457|560 441|547 446|553 451|557 446|551 462|568 443|551 462|567 438|549 465|570 441|554 449|562 450|566 447|567 452|570 458|573 465|578 435|559 440|563 439|561 452|576 444|582 453|587";

    function normalizeCoords(text) {
        return [...new Set((String(text).match(/\b\d{1,3}\|\d{1,3}\b/g) || [])
            .map(c => c.split("|").map(n => String(Number(n)).padStart(3, "0")).join("|")))];
    }

    function saveExcluded() {
        var normalized = normalizeCoords($("#barbExcluded").val());
        $("#barbExcluded").val(normalized.join(" "));
        localStorage.setItem(excludedKey, normalized.join(" "));
        return new Set(normalized);
    }

    function showResults(result, label) {
        var output = [...new Set(result)].join(" ");
        $("#coords").html(`<td style="color:${titleColor}"><p>${label}: ${result.length}</p><p>${output}</p></td>`);
        $("#script").val(output ? buildRallyScript(output) : "").toggle(Boolean(output));
    }

    function buildRallyScript(output) {
        return `javascript:(function(){var coords='${output}'.split(' '),doc=document;if(window.frames.length>0&&window.main!=null)doc=window.main.document;if(new URL(doc.URL).searchParams.get('screen')!=='place'){alert('Use the rally point page!');return;}var match=document.cookie.match(/(?:^|;\\s*)farm=([^;]*)/),index=match?Number(match[1]):0;if(!Number.isInteger(index)||index<0||index>=coords.length)index=0;var c=coords[index].split('|');var light=doc.querySelector('input[name="light"]');var spy=doc.querySelector('input[name="spy"]');if(!light){alert('Light cavalry input not found');return;}var f=light.form;if(f&&f.elements.x&&f.elements.y){f.elements.x.value=c[0];f.elements.y.value=c[1];}$(doc).find('#place_target input').val(c.join('|'));if(spy)spy.value=0;light.value=2;document.cookie='farm='+(index+1)+';expires='+new Date(2040,3,27).toUTCString()+';path=/';})();void(0);`;
    }

    $.getAll = function (
        urls, // array of URLs
        onLoad, // called when any URL is loaded, params (index, data)
        onDone, // called when all URLs successfully loaded, no params
        onError // called when a URL load fails or if onLoad throws an exception, params (error)
    ) {
        var numDone = 0;
        var lastRequestTime = 0;
        var minWaitTime = 200; // ms between requests
        loadNext();
        function loadNext() {
            if (numDone == urls.length) {
                onDone();
                return;
            }

            let now = Date.now();
            let timeElapsed = now - lastRequestTime;
            if (timeElapsed < minWaitTime) {
                let timeRemaining = minWaitTime - timeElapsed;
                setTimeout(loadNext, timeRemaining);
                return;
            }
            console.log('Getting ', urls[numDone]);
            $("#progress").css("width", `${(numDone + 1) / urls.length * 100}%`);
            lastRequestTime = now;
            $.get(urls[numDone])
                .done((data) => {
                    try {
                        onLoad(numDone, data);
                        ++numDone;
                        loadNext();
                    } catch (e) {
                        onError(e);
                    }
                })
                .fail((xhr) => {
                    onError(xhr);
                })
        }
    };




    //check if we got recent version of village list
    var currentTime = Date.parse(new Date());
    var villageListData;
    if (localStorage.getItem("barbmapVillageTime") != null) {
        mapVillageTime = localStorage.getItem("barbmapVillageTime");
        if (currentTime >= parseInt(mapVillageTime) + 60 * 60 * 24 * 1000) {
            //hour has passed
            console.log("Hour has passed, recollecting the village data");
            $.get("map/village.txt", function (data) {
                villageListData = data;
                localStorage.setItem("barbmapVillageTime", Date.parse(new Date()));
                localStorage.setItem("barbmapVillageTxt", data);
            })
                .done(function () {
                    finish(villageListData);
                });
        }
        else {
            // within same hour
            console.log("Hour not over yet, waiting to recollect, using old data");
            data = localStorage.getItem("barbmapVillageTxt");

            finish(data);
        }
    }
    else {
        //get villageTxt for first time
        console.log("Grabbing village.txt for the first time");
        $.get("map/village.txt", function (data) {
            villageListData = data;
            localStorage.setItem("barbmapVillageTime", Date.parse(new Date()));
            localStorage.setItem("barbmapVillageTxt", data);

        })
            .done(function () {
                finish(villageListData);
            });
    }

    function check_a_village(a, b, x, y, i, o) {
        var dist_points = (a - x) * (a - x) + (b - y) * (b - y);
        i *= i;
        o *= o;
        if (dist_points <= o && dist_points >= i) {
            return true;
        }
        return false;
    }

    function finish(list) {
        villages = CSVToArray(list);

        for (i = 0; i < villages.length; i++) {
            if (villages[i][4] == "0") {
                barbarianVillages.push(String(villages[i][2]).padStart(3,"0") + String(villages[i][3]).padStart(3,"0"));
            }
        }
        console.log("making display");

        if ($("#barbScript")[0]) $("#barbScript")[0].remove();


        var fakeHtml = `<div id="barbScript" class="ui-widget-content" style="background-color:${backgroundColor}">
        <table id="tableBarbShaper" class="vis" border="1" style="width: 100%;background-color:${backgroundColor};border-color:${borderColor}">
        <tr style="background-color:${backgroundColor}">
            <tr style="background-color:${backgroundColor}">
                <td id="fakeScriptTitle" style="text-align:center; width:auto; background-color:${headerColor}">
                <h2>
                    <center style="margin:10px"><u>
                            <font color="${titleColor}">Barb finder</font>
                        </u>    
                    </center>
                </h2>
            </td>
            </tr>
            <tr style="background-color:${backgroundColor}">
            <td style="text-align:center; width:auto; background-color:${backgroundColor}"><textarea id="script"  rows=7 style="width:500px;resize: none;background-color:${backgroundColor};color:${titleColor}" placeholder="Script output"></textarea></td>
            </tr>
            <tr style="background-color:${backgroundColor}">
            <td style="text-align:center; width:auto; background-color:${backgroundColor}"><textarea id="inner" maxlength=3 style="width:100px;resize: none;overflow:hidden;background-color:${backgroundColor};color:${titleColor}" placeholder="Enter inner radius"></textarea><textarea id="outer" maxlength=3 style="width:100px;resize: none;overflow:hidden;background-color:${backgroundColor};color:${titleColor}" placeholder="Enter outer radius"></textarea></td>
            </tr>
            
        <tr style="background-color:${backgroundColor}">
          <td style="color:${titleColor};text-align:center">
            <label for="barbExcluded">Loss / pink highlight exclusion list (paste coordinates)</label><br>
            <textarea id="barbExcluded" rows="4" style="width:500px;background-color:${backgroundColor};color:${titleColor}"></textarea>
            <p id="barbExcludedStatus"></p>
          </td>
        </tr>
        <tr style="background-color:${backgroundColor}">
        <td style="text-align:center; width:auto; background-color:${backgroundColor}"><input type="button"  class="btn evt-confirm-btn btn-confirm-yes" id="findCoords" onclick="findBarbs()" value="Find barbs" ><input type="button" style="display:none;" class="btn evt-confirm-btn btn-confirm-yes" id="compareCoordsBtn" onclick="grabLAPages()" value="Remove LA barbs">
        </td></tr>
          </tr>
          <tr id="coords" style="background-color:${backgroundColor};width=100px">
          </tr>
        </table>
        <hr>
        <center><img id="sophieImg" class="tooltip-delayed" title="Sophie -Shinko to Kuma-" src="https://dl.dropboxusercontent.com/s/bxoyga8wa6yuuz4/sophie2.gif" style="cursor:help; position: relative"></center>
        <br>
        <center>
        <p><font color="${titleColor}">Creator: </font><a href="https://forum.tribalwars.net/index.php?members/shinko-to-kuma.121220/" style="text-shadow:-1px -1px 0 ${titleColor},1px -1px 0 ${titleColor},-1px 1px 0 ${titleColor},1px 1px 0 ${titleColor};" title="Sophie profile" target="_blank">Sophie "Shinko to Kuma"</a>
        </p>
        </center>
        </div>`;

        $("#minimap_whole").before(fakeHtml);
        $("#script").hide();
        $("#barbExcluded").val(localStorage.getItem(excludedKey) ?? initialExcluded);
        $("#barbExcludedStatus").text("Saved exclusion coordinates: " + normalizeCoords($("#barbExcluded").val()).length);
        $("#barbExcluded").on("change", function () {
            $("#barbExcludedStatus").text("Saved exclusion coordinates: " + saveExcluded().size);
            $("#coords").empty();
            $("#script").val("").hide();
            $("#compareCoordsBtn").hide();
        });
        if (game_data.locale == "ar_AE") {
            $("#sophieImg").attr("src", "https://media2.giphy.com/media/qYr8p3Dzbet5S/giphy.gif");
        }
    }


    function findBarbs() {
        var excluded = saveExcluded();
        var inner = Number($("#inner").val());
        var outer = Number($("#outer").val());
        if (!$("#outer").val().trim() || !Number.isFinite(inner) || !Number.isFinite(outer) || inner < 0 || outer < inner) {
            alert("Enter valid radii (0 <= inner <= outer).");
            return;
        }
        var home = String(currentVillX).padStart(3,"0") + "|" + String(currentVillY).padStart(3,"0");
        var all = [...new Set(barbarianVillages.map(c => c.slice(0,3)+"|"+c.slice(3,6)))];
        var inRange = all.filter(c => {
            var d = calculateDistance(c, home);
            return d >= inner && d <= outer;
        });
        barbCoordArray = inRange.filter(c => !excluded.has(c))
            .sort((a,b) => calculateDistance(a,home)-calculateDistance(b,home));
        $("#barbExcludedStatus").text("Saved exclusions: " + excluded.size + " / Excluded in range: " + (inRange.length - barbCoordArray.length));
        showResults(barbCoordArray, "Total found");
        $("#compareCoordsBtn").toggle(barbCoordArray.length > 0);
    }

    function calculateDistance(to, from) {
        var target = extractCoords(to).match(/(\d+)\|(\d+)/);
        var source = extractCoords(from).match(/(\d+)\|(\d+)/);
        var fields = Math.sqrt(Math.pow(source[1] - target[1], 2) + Math.pow(source[2] - target[2], 2));

        return fields;
    }
    function extractCoords(src) {
        var loc = src.match(/\d+\|\d+/ig);
        return (loc ? loc[loc.length - 1] : null);
    }

    function CSVToArray(strData, strDelimiter) {
        strDelimiter = (strDelimiter || ",");
        var objPattern = new RegExp(
            (
                // Delimiters.
                "(\\" + strDelimiter + "|\\r?\\n|\\r|^)" +
                // Quoted fields.
                "(?:\"([^\"]*(?:\"\"[^\"]*)*)\"|" +
                // Standard fields.
                "([^\"\\" + strDelimiter + "\\r\\n]*))"
            ),
            "gi"
        );
        var arrData = [[]];
        var arrMatches = null;
        while (arrMatches = objPattern.exec(strData)) {
            // Get the delimiter that was found.
            var strMatchedDelimiter = arrMatches[1];
            if (
                //check if its string
                strMatchedDelimiter.length &&
                strMatchedDelimiter !== strDelimiter
            ) {
                //create new row
                arrData.push([]);
            }
            var strMatchedValue;

            if (arrMatches[2]) {

                //get rid of quotes
                strMatchedValue = arrMatches[2].replace(
                    new RegExp("\"\"", "g"),
                    "\""
                );

            } else {

                // no quotes
                strMatchedValue = arrMatches[3];
            }
            //add to array
            arrData[arrData.length - 1].push(strMatchedValue);
        }
        // Return the parsed data.
        return (arrData);
    }

    function compareDates(x) {
        var start = x,
            end = new Date(),
            diff = new Date(end - start),
            hours = diff / 1000 / 60 / 60;
        console.log("checked " + hours + " ago for village list");
        return hours;
    }
 
    function grabLAPages() {
        laPagesLinks = [];
        coordinates = [];
        //grab all pages from LA
        $.get('game.php?&screen=am_farm', function (response) {
            // check how many extra pages
            laPages = $(response).find("#plunder_list_nav").eq(0).find(".paged-nav-item");
            if (laPages.length > 0) {
                // found multiple pages
                for (var i = 0; i < laPages.length; i++) {
                    //adding all pages
                    laPagesLinks.push(game_data.link_base_pure + "am_farm&order=distance&dir=asc&Farm_page=" + i);
                }
            }
            else {
                laPagesLinks = [game_data.link_base_pure + "am_farm"];
            }
        }).done(
            function () {
                console.log("done");
                $.getAll(laPagesLinks,
                    (i, data) => {
                        console.log("Grabbing page " + i);
                        /*if ($(data).find("#recaptcha-token").outerHTML!=undefined){
                            alert("Triggered captcha! Please restart the script")
                            throw Error("Rip");
                        }*/
                        let currentPageList = normalizeCoords($(data).find("#plunder_list")[0].innerHTML);
                        coordinates = coordinates.concat(currentPageList);
                    },
                    () => {
                        console.log(coordinates);
                        console.log("Difference: ");
                        let result = compareArray(barbCoordArray, coordinates);
                        console.log(result);
                        showResults(result, "Total left without LA");
                    },
                    (error) => {
                        console.error(error);
                    })
            }
        );
    }

    function compareArray(array1, array2) {
        array1 = Object.values(array1).filter(val => !Object.values(array2).includes(val));
        return array1;
    }


}
